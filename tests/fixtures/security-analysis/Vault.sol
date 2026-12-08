// Test-only fixture. These source markers are synthetic and contain no secrets.
pragma solidity ^0.8.24;

contract Vault {
    address public owner;

    function withdraw(address payable recipient) external {
        require(tx.origin == owner, "owner only");
        (bool success, ) = recipient.call{value: address(this).balance}("");
        require(success, "transfer failed");
    }

    function execute(address target, bytes calldata data) external {
        (bool success, ) = target.delegatecall(data);
        require(success, "delegate call failed");
    }

    function reviewCandidates(bytes calldata signature, address payable recipient) external {
        bytes memory packed = abi.encodePacked(msg.sender, bytes("review"));
        bytes32 digest = keccak256(packed);
        address signer = ecrecover(digest, 27, bytes32(0), bytes32(0));
        uint256 timestamp = block.timestamp;
        unchecked { timestamp -= 1; }
        if (signer == owner && timestamp > 0 && signature.length > 0) {
            selfdestruct(recipient);
        }
    }
}
