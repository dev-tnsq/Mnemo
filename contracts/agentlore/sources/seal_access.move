address 0x1 {
module seal_access {
    use std::signer;
    use std::vector;
    use sui::object::UID;

    struct AccessApproval has key {
        id: UID,
        blob_id: vector<u8>,
        granted_to: address,
        expiry_epoch: u64,
    }

    public entry fun seal_approve(approver: &signer, blob_id: vector<u8>, access_token_obj: address) {
        // Minimal approval that mints an AccessApproval owned by approver
        let id = UID::new(approver);
        let granted_to = access_token_obj; // store token holder address
        let approval = AccessApproval { id, blob_id, granted_to, expiry_epoch: 0 };
        move_to(approver, approval);
    }
}
}
/// AgentLore Seal Access Control Module
///
/// Implements seal_approve functions for Seal threshold encryption.
/// Controls who can decrypt memory blobs based on AccessToken ownership.
module agentlore::seal_access;

use agentlore::marketplace::AccessToken;

// ============ Error Codes ============

const ENoValidAccess: u64 = 0;

// ============ Seal Approve Functions ============

/// Seal approve function for memory decryption.
/// Called by Seal key servers during dry-run to verify access.
/// The key servers will only release decryption keys if this function
/// succeeds (does not abort).
///
/// Parameters:
/// - id: The identity bytes (Seal-provided, represents the encrypted data ID)
/// - access: The buyer's AccessToken proving they purchased/leased the memory
/// - ctx: Transaction context to check epoch for lease expiry
///
/// This function succeeds if the caller owns a valid AccessToken.
/// For permanent access: always succeeds.
/// For lease access: succeeds only if current epoch <= expiry epoch.
public entry fun seal_approve(
    _id: vector<u8>,
    access: &AccessToken,
    ctx: &TxContext,
) {
    // Check that the access token belongs to the transaction sender
    assert!(agentlore::marketplace::access_owner(access) == ctx.sender(), ENoValidAccess);
    
    // Check if access is still valid (handles lease expiry)
    assert!(agentlore::marketplace::is_access_valid(access, ctx), ENoValidAccess);
}

/// Seal approve variant that also checks listing ID matches
/// Use this when you want to ensure the access token is for a specific listing
public entry fun seal_approve_for_listing(
    _id: vector<u8>,
    access: &AccessToken,
    expected_listing_id: ID,
    ctx: &TxContext,
) {
    assert!(agentlore::marketplace::access_owner(access) == ctx.sender(), ENoValidAccess);
    assert!(agentlore::marketplace::is_access_valid(access, ctx), ENoValidAccess);
    assert!(agentlore::marketplace::access_listing_id(access) == expected_listing_id, ENoValidAccess);
}
