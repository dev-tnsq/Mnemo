address 0x1 {
module memory_package {
    use std::signer;
    use std::vector;
    use std::option;
    use sui::object::{UID};

    struct MemoryPackage has key {
        id: UID,
        domain: vector<u8>,
        description: vector<u8>,
        blobs: vector<vector<u8>>,
        creator: address,
        created_at: u64,
    }

    public entry fun create_and_transfer(
        signer: &signer,
        domain: vector<u8>,
        description: vector<u8>,
        blobs: vector<vector<u8>>,
        _types: vector<u8>,
        _sizes: vector<u64>,
        _total_trades: u64,
        _profitable_trades: u64,
        _win_rate_bps: u64,
        _net_pnl: u64,
        _is_profitable: bool,
        _verification_digest: vector<u8>,
        verified_at_ms: u64,
        _num_decisions: u64,
        _embedding_dim: u64,
        _tags: vector<vector<u8>>,
        _clock: address
    ) {
        let id = UID::new(signer);
        let creator_addr = signer::address_of(signer);
        let package = MemoryPackage { id, domain, description, blobs, creator: creator_addr, created_at: verified_at_ms };
        move_to(signer, package);
    }
}
}
/// AgentLore Memory Package Module
/// 
/// Defines the core MemoryPackage object that represents a collection of
/// agent memories stored on Walrus with access controlled by Seal.
module agentlore::memory_package;

use sui::event;
use sui::clock::Clock;

// ============ Error Codes ============

const ENotOwner: u64 = 0;
const EInvalidFreshnessScore: u64 = 1;
const EEmptyBlobId: u64 = 2;

// ============ Events ============

/// Emitted when a new MemoryPackage is created
public struct MemoryPackageCreated has copy, drop {
    package_id: ID,
    creator: address,
    domain: vector<u8>,
    created_at_ms: u64,
}

/// Emitted when a MemoryPackage is updated
public struct MemoryPackageUpdated has copy, drop {
    package_id: ID,
    new_freshness: u64,
}

// ============ Core Objects ============

/// BlobReference stores a Walrus blob ID and its type classification
public struct BlobReference has store, copy, drop {
    /// Walrus blob ID (base64url encoded string as bytes)
    blob_id: vector<u8>,
    /// Type: 0=decision_log (encrypted), 1=strategy (encrypted), 
    /// 2=embedding (public), 3=context_template (public post-purchase)
    blob_type: u8,
    /// Size in bytes
    size_bytes: u64,
}

/// PerformanceMetadata holds verified on-chain performance data
public struct PerformanceMetadata has store, copy, drop {
    /// Total number of decisions in this memory
    total_decisions: u64,
    /// Number of profitable/successful outcomes
    successful_outcomes: u64,
    /// Win rate in basis points (e.g., 7500 = 75%)
    win_rate_bps: u64,
    /// Total PnL in MIST (can be negative represented as 0 for loss)
    total_pnl_mist: u64,
    /// Whether PnL is positive
    is_profitable: bool,
    /// DeepBook verification transaction digest (empty if not DeepBook verified)
    verification_digest: vector<u8>,
    /// Timestamp of verification
    verified_at_ms: u64,
}

/// The core MemoryPackage object — an owned Sui object representing
/// a package of agent memories with blob references, metadata, and access control.
public struct MemoryPackage has key, store {
    id: UID,
    /// Creator/owner address
    creator: address,
    /// Domain/category of the memory (e.g., "trading", "gaming", "social")
    domain: vector<u8>,
    /// Human-readable description
    description: vector<u8>,
    /// References to Walrus blobs
    blob_refs: vector<BlobReference>,
    /// Verified performance data
    performance: PerformanceMetadata,
    /// Freshness score (0-10000 basis points, decays per epoch)
    freshness_score: u64,
    /// Epoch when freshness was last updated
    freshness_epoch: u64,
    /// Number of atomic decision units
    memory_count: u64,
    /// Embedding dimensions (e.g., 384 for MiniLM)
    embedding_dim: u64,
    /// Creation timestamp
    created_at_ms: u64,
    /// Last update timestamp
    updated_at_ms: u64,
    /// Tags for discovery
    tags: vector<vector<u8>>,
}

// ============ Public Functions ============

/// Create a new MemoryPackage
public fun create(
    domain: vector<u8>,
    description: vector<u8>,
    blob_refs: vector<BlobReference>,
    performance: PerformanceMetadata,
    memory_count: u64,
    embedding_dim: u64,
    tags: vector<vector<u8>>,
    clock: &Clock,
    ctx: &mut TxContext,
): MemoryPackage {
    assert!(!domain.is_empty(), EEmptyBlobId);

    let now_ms = clock.timestamp_ms();
    let sender = ctx.sender();

    let package = MemoryPackage {
        id: object::new(ctx),
        creator: sender,
        domain,
        description,
        blob_refs,
        performance,
        freshness_score: 10000, // Start at 100% fresh
        freshness_epoch: ctx.epoch(),
        memory_count,
        embedding_dim,
        created_at_ms: now_ms,
        updated_at_ms: now_ms,
        tags,
    };

    event::emit(MemoryPackageCreated {
        package_id: object::id(&package),
        creator: sender,
        domain: package.domain,
        created_at_ms: now_ms,
    });

    package
}

/// Create a new BlobReference
public fun new_blob_ref(
    blob_id: vector<u8>,
    blob_type: u8,
    size_bytes: u64,
): BlobReference {
    assert!(!blob_id.is_empty(), EEmptyBlobId);
    BlobReference { blob_id, blob_type, size_bytes }
}

/// Create a new PerformanceMetadata
public fun new_performance(
    total_decisions: u64,
    successful_outcomes: u64,
    win_rate_bps: u64,
    total_pnl_mist: u64,
    is_profitable: bool,
    verification_digest: vector<u8>,
    verified_at_ms: u64,
): PerformanceMetadata {
    PerformanceMetadata {
        total_decisions,
        successful_outcomes,
        win_rate_bps,
        total_pnl_mist,
        is_profitable,
        verification_digest,
        verified_at_ms,
    }
}

/// Update the freshness score (decays over time)
public fun update_freshness(
    package: &mut MemoryPackage,
    new_freshness: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(package.creator == ctx.sender(), ENotOwner);
    assert!(new_freshness <= 10000, EInvalidFreshnessScore);
    
    package.freshness_score = new_freshness;
    package.freshness_epoch = ctx.epoch();
    package.updated_at_ms = clock.timestamp_ms();

    event::emit(MemoryPackageUpdated {
        package_id: object::id(package),
        new_freshness,
    });
}

/// Add a new blob reference to the package
public fun add_blob_ref(
    package: &mut MemoryPackage,
    blob_ref: BlobReference,
    ctx: &mut TxContext,
) {
    assert!(package.creator == ctx.sender(), ENotOwner);
    package.blob_refs.push_back(blob_ref);
}

// ============ Accessor Functions ============

public fun id(package: &MemoryPackage): ID {
    object::id(package)
}

public fun creator(package: &MemoryPackage): address {
    package.creator
}

public fun domain(package: &MemoryPackage): vector<u8> {
    package.domain
}

public fun description(package: &MemoryPackage): vector<u8> {
    package.description
}

public fun blob_refs(package: &MemoryPackage): &vector<BlobReference> {
    &package.blob_refs
}

public fun performance(package: &MemoryPackage): &PerformanceMetadata {
    &package.performance
}

public fun freshness_score(package: &MemoryPackage): u64 {
    package.freshness_score
}

public fun memory_count(package: &MemoryPackage): u64 {
    package.memory_count
}

public fun embedding_dim(package: &MemoryPackage): u64 {
    package.embedding_dim
}

public fun created_at_ms(package: &MemoryPackage): u64 {
    package.created_at_ms
}

public fun tags(package: &MemoryPackage): &vector<vector<u8>> {
    &package.tags
}

// BlobReference accessors
public fun blob_ref_id(ref: &BlobReference): vector<u8> {
    ref.blob_id
}

public fun blob_ref_type(ref: &BlobReference): u8 {
    ref.blob_type
}

public fun blob_ref_size(ref: &BlobReference): u64 {
    ref.size_bytes
}

// PerformanceMetadata accessors
public fun perf_total_decisions(perf: &PerformanceMetadata): u64 {
    perf.total_decisions
}

public fun perf_win_rate_bps(perf: &PerformanceMetadata): u64 {
    perf.win_rate_bps
}

public fun perf_is_profitable(perf: &PerformanceMetadata): bool {
    perf.is_profitable
}

public fun perf_verification_digest(perf: &PerformanceMetadata): vector<u8> {
    perf.verification_digest
}

// ============ Entry Functions ============

/// Entry function to create and transfer a MemoryPackage to the sender
public entry fun create_and_transfer(
    domain: vector<u8>,
    description: vector<u8>,
    // Blob data passed as parallel vectors
    blob_ids: vector<vector<u8>>,
    blob_types: vector<u8>,
    blob_sizes: vector<u64>,
    // Performance data
    total_decisions: u64,
    successful_outcomes: u64,
    win_rate_bps: u64,
    total_pnl_mist: u64,
    is_profitable: bool,
    verification_digest: vector<u8>,
    verified_at_ms: u64,
    // Memory metadata
    memory_count: u64,
    embedding_dim: u64,
    tags: vector<vector<u8>>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let mut blob_refs = vector[];
    let len = blob_ids.length();
    let mut i = 0;
    while (i < len) {
        blob_refs.push_back(new_blob_ref(
            blob_ids[i],
            blob_types[i],
            blob_sizes[i],
        ));
        i = i + 1;
    };

    let perf = new_performance(
        total_decisions,
        successful_outcomes,
        win_rate_bps,
        total_pnl_mist,
        is_profitable,
        verification_digest,
        verified_at_ms,
    );

    let package = create(
        domain,
        description,
        blob_refs,
        perf,
        memory_count,
        embedding_dim,
        tags,
        clock,
        ctx,
    );

    transfer::transfer(package, ctx.sender());
}
