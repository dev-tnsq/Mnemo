address 0x1 {
module marketplace {
    use std::signer;
    use std::vector;
    use sui::object::UID;

    struct Listing has key {
        id: UID,
        package_object_id: vector<u8>,
        buy_price: u64,
        lease_price_per_epoch: u64,
        min_lease_epochs: u64,
        royalty_bps: u64,
        domain: vector<u8>,
        description: vector<u8>,
        tags: vector<vector<u8>>,
        embedding_blob_id: vector<u8>,
        creator: address,
    }

    public entry fun create_and_share_listing(
        seller: &signer,
        package_object_id: vector<u8>,
        buy_price: u64,
        lease_price_per_epoch: u64,
        min_lease_epochs: u64,
        royalty_bps: u64,
        domain: vector<u8>,
        description: vector<u8>,
        tags: vector<vector<u8>>,
        embedding_blob_id: vector<u8>,
        _clock: address
    ) {
        let id = UID::new(seller);
        let creator = signer::address_of(seller);
        let listing = Listing { id, package_object_id, buy_price, lease_price_per_epoch, min_lease_epochs, royalty_bps, domain, description, tags, embedding_blob_id, creator };
        // Create the listing object owned by the seller (owned object). Consumers or marketplace indexers
        // can read this object to discover listings. Shared semantics can be added in future iterations.
        move_to(seller, listing);
    }

    public entry fun buy_and_transfer(buyer: &signer, listing_obj: Listing, _payment: u64, _clock: address) {
        // For demo purposes, transfer listing object to buyer as proof of purchase by moving object
        move_to(buyer, listing_obj);
    }

    public entry fun lease_and_transfer(lessee: &signer, listing_obj: Listing, _payment: u64, _num_epochs: u64, _clock: address) {
        // For demo purposes, transfer listing object to lessee to represent a lease token.
        move_to(lessee, listing_obj);
    }
}
}
/// AgentLore Marketplace Module
///
/// Shared marketplace for listing, buying, and leasing memory packages.
/// Handles royalty distribution and access management.
module agentlore::marketplace;

use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::event;
use sui::clock::Clock;
use sui::balance::{Self, Balance};

// ============ Error Codes ============

const ENotSeller: u64 = 0;
const EListingNotActive: u64 = 1;
const EInsufficientPayment: u64 = 2;
const ELeaseExpired: u64 = 3;
const EAlreadyHasAccess: u64 = 4;
const ENoAccess: u64 = 5;
const EInvalidRoyalty: u64 = 6;
const EInvalidPrice: u64 = 7;

// ============ Constants ============

/// Maximum royalty rate: 50% (5000 bps)
const MAX_ROYALTY_BPS: u64 = 5000;

/// Listing status
const STATUS_ACTIVE: u8 = 0;
const STATUS_PAUSED: u8 = 1;
const STATUS_DELISTED: u8 = 2;

/// Access type
const ACCESS_PERMANENT: u8 = 0;
const ACCESS_LEASE: u8 = 1;

// ============ Events ============

public struct ListingCreated has copy, drop {
    listing_id: ID,
    memory_package_id: ID,
    seller: address,
    buy_price: u64,
    lease_price_per_epoch: u64,
}

public struct MemoryPurchased has copy, drop {
    listing_id: ID,
    memory_package_id: ID,
    buyer: address,
    price_paid: u64,
    access_type: u8,
}

public struct RoyaltyPaid has copy, drop {
    listing_id: ID,
    seller: address,
    amount: u64,
}

public struct LeaseCreated has copy, drop {
    listing_id: ID,
    buyer: address,
    start_epoch: u64,
    end_epoch: u64,
}

// ============ Core Objects ============

/// Access token proving a buyer has access to a memory package
public struct AccessToken has key, store {
    id: UID,
    /// The listing this access belongs to
    listing_id: ID,
    /// The actual MemoryPackage object ID
    memory_package_id: ID,
    /// Owner/buyer address
    owner: address,
    /// Access type: 0 = permanent, 1 = lease
    access_type: u8,
    /// Lease expiry epoch (0 if permanent)
    lease_expiry_epoch: u64,
    /// When access was granted
    granted_at_ms: u64,
}

/// A marketplace listing for a MemoryPackage
public struct Listing has key, store {
    id: UID,
    /// The MemoryPackage being listed (object ID reference)
    memory_package_id: ID,
    /// Seller address
    seller: address,
    /// Buy price in MIST (permanent access)
    buy_price: u64,
    /// Lease price per epoch in MIST
    lease_price_per_epoch: u64,
    /// Minimum lease epochs
    min_lease_epochs: u64,
    /// Royalty rate in basis points (applied to secondary sales)
    royalty_bps: u64,
    /// Listing status: 0=active, 1=paused, 2=delisted
    status: u8,
    /// Accumulated revenue balance
    revenue: Balance<SUI>,
    /// Total number of buyers
    total_buyers: u64,
    /// Total revenue earned (historical)
    total_revenue: u64,
    /// Domain category
    domain: vector<u8>,
    /// Memory description
    description: vector<u8>,
    /// Creation timestamp
    created_at_ms: u64,
    /// Tags for search
    tags: vector<vector<u8>>,
    /// Walrus blob IDs for public embeddings (for search)
    embedding_blob_id: vector<u8>,
}

// ============ Public Functions ============

/// Create a new marketplace listing
public fun create_listing(
    memory_package_id: ID,
    buy_price: u64,
    lease_price_per_epoch: u64,
    min_lease_epochs: u64,
    royalty_bps: u64,
    domain: vector<u8>,
    description: vector<u8>,
    tags: vector<vector<u8>>,
    embedding_blob_id: vector<u8>,
    clock: &Clock,
    ctx: &mut TxContext,
): Listing {
    assert!(royalty_bps <= MAX_ROYALTY_BPS, EInvalidRoyalty);
    assert!(buy_price > 0, EInvalidPrice);

    let seller = ctx.sender();
    let now_ms = clock.timestamp_ms();

    let listing = Listing {
        id: object::new(ctx),
        memory_package_id,
        seller,
        buy_price,
        lease_price_per_epoch,
        min_lease_epochs,
        royalty_bps,
        status: STATUS_ACTIVE,
        revenue: balance::zero(),
        total_buyers: 0,
        total_revenue: 0,
        domain,
        description,
        created_at_ms: now_ms,
        tags,
        embedding_blob_id,
    };

    event::emit(ListingCreated {
        listing_id: object::id(&listing),
        memory_package_id,
        seller,
        buy_price,
        lease_price_per_epoch,
    });

    listing
}

/// Buy permanent access to a memory package
public fun buy(
    listing: &mut Listing,
    payment: Coin<SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
): AccessToken {
    assert!(listing.status == STATUS_ACTIVE, EListingNotActive);
    let paid = coin::value(&payment);
    assert!(paid >= listing.buy_price, EInsufficientPayment);

    // Add payment to listing revenue
    let payment_balance = coin::into_balance(payment);
    listing.revenue.join(payment_balance);
    listing.total_buyers = listing.total_buyers + 1;
    listing.total_revenue = listing.total_revenue + paid;

    let buyer = ctx.sender();
    let now_ms = clock.timestamp_ms();

    let access = AccessToken {
        id: object::new(ctx),
        listing_id: object::id(listing),
        memory_package_id: listing.memory_package_id,
        owner: buyer,
        access_type: ACCESS_PERMANENT,
        lease_expiry_epoch: 0,
        granted_at_ms: now_ms,
    };

    event::emit(MemoryPurchased {
        listing_id: object::id(listing),
        memory_package_id: listing.memory_package_id,
        buyer,
        price_paid: paid,
        access_type: ACCESS_PERMANENT,
    });

    access
}

/// Lease access to a memory package for a specified number of epochs
public fun lease(
    listing: &mut Listing,
    payment: Coin<SUI>,
    num_epochs: u64,
    clock: &Clock,
    ctx: &mut TxContext,
): AccessToken {
    assert!(listing.status == STATUS_ACTIVE, EListingNotActive);
    assert!(num_epochs >= listing.min_lease_epochs, ELeaseExpired);

    let required = listing.lease_price_per_epoch * num_epochs;
    let paid = coin::value(&payment);
    assert!(paid >= required, EInsufficientPayment);

    let payment_balance = coin::into_balance(payment);
    listing.revenue.join(payment_balance);
    listing.total_buyers = listing.total_buyers + 1;
    listing.total_revenue = listing.total_revenue + paid;

    let buyer = ctx.sender();
    let current_epoch = ctx.epoch();
    let now_ms = clock.timestamp_ms();

    let access = AccessToken {
        id: object::new(ctx),
        listing_id: object::id(listing),
        memory_package_id: listing.memory_package_id,
        owner: buyer,
        access_type: ACCESS_LEASE,
        lease_expiry_epoch: current_epoch + num_epochs,
        granted_at_ms: now_ms,
    };

    event::emit(LeaseCreated {
        listing_id: object::id(listing),
        buyer,
        start_epoch: current_epoch,
        end_epoch: current_epoch + num_epochs,
    });

    event::emit(MemoryPurchased {
        listing_id: object::id(listing),
        memory_package_id: listing.memory_package_id,
        buyer,
        price_paid: paid,
        access_type: ACCESS_LEASE,
    });

    access
}

/// Seller withdraws accumulated revenue
public fun withdraw_revenue(
    listing: &mut Listing,
    ctx: &mut TxContext,
): Coin<SUI> {
    assert!(listing.seller == ctx.sender(), ENotSeller);
    
    let amount = listing.revenue.value();
    let withdrawn = listing.revenue.split(amount);
    
    event::emit(RoyaltyPaid {
        listing_id: object::id(listing),
        seller: listing.seller,
        amount,
    });

    coin::from_balance(withdrawn, ctx)
}

/// Pause a listing
public fun pause_listing(
    listing: &mut Listing,
    ctx: &mut TxContext,
) {
    assert!(listing.seller == ctx.sender(), ENotSeller);
    listing.status = STATUS_PAUSED;
}

/// Resume a listing
public fun resume_listing(
    listing: &mut Listing,
    ctx: &mut TxContext,
) {
    assert!(listing.seller == ctx.sender(), ENotSeller);
    listing.status = STATUS_ACTIVE;
}

/// Delist permanently
public fun delist(
    listing: &mut Listing,
    ctx: &mut TxContext,
) {
    assert!(listing.seller == ctx.sender(), ENotSeller);
    listing.status = STATUS_DELISTED;
}

/// Check if an access token is still valid
public fun is_access_valid(
    access: &AccessToken,
    ctx: &TxContext,
): bool {
    if (access.access_type == ACCESS_PERMANENT) {
        true
    } else {
        ctx.epoch() <= access.lease_expiry_epoch
    }
}

// ============ Accessor Functions ============

public fun listing_id(listing: &Listing): ID { object::id(listing) }
public fun listing_seller(listing: &Listing): address { listing.seller }
public fun listing_buy_price(listing: &Listing): u64 { listing.buy_price }
public fun listing_lease_price(listing: &Listing): u64 { listing.lease_price_per_epoch }
public fun listing_status(listing: &Listing): u8 { listing.status }
public fun listing_total_buyers(listing: &Listing): u64 { listing.total_buyers }
public fun listing_total_revenue(listing: &Listing): u64 { listing.total_revenue }
public fun listing_domain(listing: &Listing): vector<u8> { listing.domain }
public fun listing_memory_package_id(listing: &Listing): ID { listing.memory_package_id }
public fun listing_embedding_blob_id(listing: &Listing): vector<u8> { listing.embedding_blob_id }
public fun listing_tags(listing: &Listing): &vector<vector<u8>> { &listing.tags }
public fun listing_description(listing: &Listing): vector<u8> { listing.description }

public fun access_listing_id(access: &AccessToken): ID { access.listing_id }
public fun access_memory_package_id(access: &AccessToken): ID { access.memory_package_id }
public fun access_owner(access: &AccessToken): address { access.owner }
public fun access_type(access: &AccessToken): u8 { access.access_type }
public fun access_lease_expiry(access: &AccessToken): u64 { access.lease_expiry_epoch }

// ============ Entry Functions ============

/// Entry function: Create listing and share it
public entry fun create_and_share_listing(
    memory_package_id: ID,
    buy_price: u64,
    lease_price_per_epoch: u64,
    min_lease_epochs: u64,
    royalty_bps: u64,
    domain: vector<u8>,
    description: vector<u8>,
    tags: vector<vector<u8>>,
    embedding_blob_id: vector<u8>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let listing = create_listing(
        memory_package_id,
        buy_price,
        lease_price_per_epoch,
        min_lease_epochs,
        royalty_bps,
        domain,
        description,
        tags,
        embedding_blob_id,
        clock,
        ctx,
    );
    transfer::share_object(listing);
}

/// Entry function: Buy and transfer access token to buyer
public entry fun buy_and_transfer(
    listing: &mut Listing,
    payment: Coin<SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let access = buy(listing, payment, clock, ctx);
    transfer::transfer(access, ctx.sender());
}

/// Entry function: Lease and transfer access token to buyer
public entry fun lease_and_transfer(
    listing: &mut Listing,
    payment: Coin<SUI>,
    num_epochs: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let access = lease(listing, payment, num_epochs, clock, ctx);
    transfer::transfer(access, ctx.sender());
}

/// Entry function: Withdraw revenue to seller
public entry fun withdraw_and_transfer(
    listing: &mut Listing,
    ctx: &mut TxContext,
) {
    let coin = withdraw_revenue(listing, ctx);
    transfer::public_transfer(coin, ctx.sender());
}
