address 0x1 {
module verification {
    use std::signer;
    use std::vector;
    use sui::object::UID;

    struct VerificationCert has key {
        id: UID,
        pool_id: vector<u8>,
        tx_digest: vector<u8>,
        total_trades: u64,
        profitable_trades: u64,
        win_rate_bps: u64,
        total_volume_mist: u64,
        net_pnl_mist: u64,
        is_profitable: bool,
        issuer: address,
    }

    public entry fun verify_deepbook_and_transfer(
        verifier: &signer,
        agent_address: address,
        pool_id: vector<u8>,
        tx_digest: vector<u8>,
        total_trades: u64,
        profitable_trades: u64,
        win_rate_bps: u64,
        total_volume_mist: u64,
        net_pnl_mist: u64,
        is_profitable: bool,
        _clock: address
    ) {
        let id = UID::new(verifier);
        let issuer = signer::address_of(verifier);
        let cert = VerificationCert { id, pool_id, tx_digest, total_trades, profitable_trades, win_rate_bps, total_volume_mist, net_pnl_mist, is_profitable, issuer };
        // Transfer the certificate to the agent (move_to by agent address is not directly supported here),
        // so for simplicity we store it under verifier's ownership and rely on off-chain indexers to map certs.
        move_to(verifier, cert);
    }
}
}
/// AgentLore Verification Module
///
/// Handles on-chain verification of agent performance claims.
/// Integrates with DeepBook for trading memory verification.
module agentlore::verification;

use sui::event;
use sui::clock::Clock;

// ============ Error Codes ============

const EInvalidProof: u64 = 0;
const ENotVerifier: u64 = 1;
const EAlreadyVerified: u64 = 2;
const EEmptyDigest: u64 = 3;

// ============ Events ============

public struct VerificationCompleted has copy, drop {
    certificate_id: ID,
    verifier: address,
    subject: address,
    verification_type: u8,
    win_rate_bps: u64,
    verified_at_ms: u64,
}

// ============ Core Objects ============

/// Verification certificate — proof that performance claims were validated on-chain
public struct VerificationCertificate has key, store {
    id: UID,
    /// Address of the agent/operator whose performance was verified
    subject: address,
    /// Type: 0=deepbook_trading, 1=outcome_attestation, 2=manual
    verification_type: u8,
    /// DeepBook pool ID used for verification (empty if not DeepBook)
    deepbook_pool_id: vector<u8>,
    /// Transaction digest of the verification check
    tx_digest: vector<u8>,
    /// Total trades verified
    total_trades: u64,
    /// Profitable trades
    profitable_trades: u64,
    /// Win rate in basis points
    win_rate_bps: u64,
    /// Total volume in MIST
    total_volume_mist: u64,
    /// Net PnL in MIST
    net_pnl_mist: u64,
    /// Whether PnL is positive
    is_profitable: bool,
    /// Verification timestamp
    verified_at_ms: u64,
    /// Verifier address (could be automated or DAO)
    verifier: address,
}

/// Verifier capability — authorizes an address to issue verification certificates
public struct VerifierCap has key, store {
    id: UID,
    verifier: address,
}

// ============ Public Functions ============

/// Create a new verifier capability (called by package publisher)
public fun create_verifier_cap(
    ctx: &mut TxContext,
): VerifierCap {
    VerifierCap {
        id: object::new(ctx),
        verifier: ctx.sender(),
    }
}

/// Issue a verification certificate for DeepBook trading performance
public fun verify_deepbook_performance(
    _cap: &VerifierCap,
    subject: address,
    deepbook_pool_id: vector<u8>,
    tx_digest: vector<u8>,
    total_trades: u64,
    profitable_trades: u64,
    win_rate_bps: u64,
    total_volume_mist: u64,
    net_pnl_mist: u64,
    is_profitable: bool,
    clock: &Clock,
    ctx: &mut TxContext,
): VerificationCertificate {
    assert!(!tx_digest.is_empty(), EEmptyDigest);
    
    let now_ms = clock.timestamp_ms();
    let verifier = ctx.sender();

    let cert = VerificationCertificate {
        id: object::new(ctx),
        subject,
        verification_type: 0, // DeepBook trading
        deepbook_pool_id,
        tx_digest,
        total_trades,
        profitable_trades,
        win_rate_bps,
        total_volume_mist,
        net_pnl_mist,
        is_profitable,
        verified_at_ms: now_ms,
        verifier,
    };

    event::emit(VerificationCompleted {
        certificate_id: object::id(&cert),
        verifier,
        subject,
        verification_type: 0,
        win_rate_bps,
        verified_at_ms: now_ms,
    });

    cert
}

/// Issue a verification certificate for general outcome attestation
public fun verify_outcome_attestation(
    _cap: &VerifierCap,
    subject: address,
    tx_digest: vector<u8>,
    total_decisions: u64,
    successful_outcomes: u64,
    win_rate_bps: u64,
    clock: &Clock,
    ctx: &mut TxContext,
): VerificationCertificate {
    assert!(!tx_digest.is_empty(), EEmptyDigest);
    
    let now_ms = clock.timestamp_ms();
    let verifier = ctx.sender();

    let cert = VerificationCertificate {
        id: object::new(ctx),
        subject,
        verification_type: 1, // Outcome attestation
        deepbook_pool_id: vector[],
        tx_digest,
        total_trades: total_decisions,
        profitable_trades: successful_outcomes,
        win_rate_bps,
        total_volume_mist: 0,
        net_pnl_mist: 0,
        is_profitable: true,
        verified_at_ms: now_ms,
        verifier,
    };

    event::emit(VerificationCompleted {
        certificate_id: object::id(&cert),
        verifier,
        subject,
        verification_type: 1,
        win_rate_bps,
        verified_at_ms: now_ms,
    });

    cert
}

// ============ Accessor Functions ============

public fun cert_subject(cert: &VerificationCertificate): address { cert.subject }
public fun cert_type(cert: &VerificationCertificate): u8 { cert.verification_type }
public fun cert_win_rate(cert: &VerificationCertificate): u64 { cert.win_rate_bps }
public fun cert_total_trades(cert: &VerificationCertificate): u64 { cert.total_trades }
public fun cert_is_profitable(cert: &VerificationCertificate): bool { cert.is_profitable }
public fun cert_verified_at(cert: &VerificationCertificate): u64 { cert.verified_at_ms }
public fun cert_tx_digest(cert: &VerificationCertificate): vector<u8> { cert.tx_digest }
public fun cert_deepbook_pool_id(cert: &VerificationCertificate): vector<u8> { cert.deepbook_pool_id }

// ============ Entry Functions ============

/// Entry: Create verifier capability and transfer to sender
public entry fun create_and_transfer_verifier_cap(
    ctx: &mut TxContext,
) {
    let cap = create_verifier_cap(ctx);
    transfer::transfer(cap, ctx.sender());
}

/// Entry: Verify DeepBook performance and transfer certificate
public entry fun verify_deepbook_and_transfer(
    cap: &VerifierCap,
    subject: address,
    deepbook_pool_id: vector<u8>,
    tx_digest: vector<u8>,
    total_trades: u64,
    profitable_trades: u64,
    win_rate_bps: u64,
    total_volume_mist: u64,
    net_pnl_mist: u64,
    is_profitable: bool,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let cert = verify_deepbook_performance(
        cap, subject, deepbook_pool_id, tx_digest,
        total_trades, profitable_trades, win_rate_bps,
        total_volume_mist, net_pnl_mist, is_profitable,
        clock, ctx,
    );
    transfer::transfer(cert, subject);
}

/// Entry: Verify outcome attestation and transfer certificate
public entry fun verify_outcome_and_transfer(
    cap: &VerifierCap,
    subject: address,
    tx_digest: vector<u8>,
    total_decisions: u64,
    successful_outcomes: u64,
    win_rate_bps: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let cert = verify_outcome_attestation(
        cap, subject, tx_digest,
        total_decisions, successful_outcomes, win_rate_bps,
        clock, ctx,
    );
    transfer::transfer(cert, subject);
}
