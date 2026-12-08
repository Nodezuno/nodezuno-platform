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
}
