address 0x1 {
module memory_tests {
    use sui::test;
    use sui::signer;
    use std::vector;
    use memory_package;
    use marketplace;

    #[test]
    public entry fun test_create_memory_and_listing() {
        let signer = test::default_signer();

        let domain = vector::utf8(b"trading");
        let desc = vector::utf8(b"test memory");
        let blobs = vector::empty<vector<u8>>();

        // Call create_and_transfer to mint a MemoryPackage
        memory_package::create_and_transfer(&signer, domain, desc, blobs, vector::empty(), vector::empty(), 0, 0, 0, 0, false, vector::empty(), 0, 0, 0, vector::empty(), signer::address_of(&signer));

        // Create a listing for the package (we pass placeholder bytes for package id)
        let pkg_id = vector::utf8(b"pkg-placeholder");
        let tags = vector::empty<vector<u8>>();
        marketplace::create_and_share_listing(&signer, pkg_id, 100, 10, 1, 0, vector::utf8(b"trading"), vector::utf8(b"desc"), tags, vector::utf8(b"embed"), signer::address_of(&signer));
    }
}
}
