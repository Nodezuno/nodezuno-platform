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

    function riskyTransfer(address token, address recipientAddress) external {
        IToken(token).transfer(recipientAddress, 1);
    }

    function guardedDelegate(address target, bytes calldata data) external onlyOwner {
        target.delegatecall(data);
    }

    function checkedTransfer(address token, address recipientAddress) external {
        require(IToken(token).transfer(recipientAddress, 1), "transfer failed");
    }

    function recipient() internal view returns (address) { return owner; }
}

interface IToken {
    function transfer(address recipientAddress, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipientAddress, uint256 amount) external returns (bool);
}
