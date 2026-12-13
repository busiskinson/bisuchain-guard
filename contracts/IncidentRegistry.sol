// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IncidentRegistry (BISU Chain-Guard)
/// @notice Stores only a random incident reference ID and the SHA-256 hash of
/// the finalized record. Never put names, student IDs, photos or descriptions on
/// a public blockchain.
/// @dev A matching hash shows the record is unchanged since registration. It
/// does not show that the incident happened as described.
contract IncidentRegistry {
    struct Record {
        bytes32 recordHash;
        uint64 registeredAt;
    }

    /// The account that deployed the contract. It chooses who may register.
    address public immutable owner;

    mapping(address => bool) public isRegistrar;
    mapping(bytes32 => Record) private records;

    event IncidentRegistered(
        bytes32 indexed referenceKey,
        string referenceId,
        bytes32 recordHash,
        address indexed registrar,
        uint256 registeredAt
    );
    event RegistrarChanged(address indexed account, bool allowed);

    error NotAllowed();
    error EmptyValue();
    error AlreadyRegistered();

    /// @param registrar The wallet of the backend server.
    constructor(address registrar) {
        owner = msg.sender;
        isRegistrar[registrar] = true;
        emit RegistrarChanged(registrar, true);
    }

    /// Add or remove a server wallet, for example after a key is exposed.
    function setRegistrar(address account, bool allowed) external {
        if (msg.sender != owner) revert NotAllowed();
        isRegistrar[account] = allowed;
        emit RegistrarChanged(account, allowed);
    }

    /// Register a record's hash. Each reference ID can be registered only once
    /// and can never be changed or removed.
    function registerIncident(string calldata referenceId, bytes32 recordHash) external {
        if (!isRegistrar[msg.sender]) revert NotAllowed();
        if (bytes(referenceId).length == 0 || recordHash == bytes32(0)) revert EmptyValue();
        bytes32 key = keccak256(bytes(referenceId));
        if (records[key].registeredAt != 0) revert AlreadyRegistered();
        records[key] = Record(recordHash, uint64(block.timestamp));
        emit IncidentRegistered(key, referenceId, recordHash, msg.sender, block.timestamp);
    }

    function getRecord(string calldata referenceId)
        external
        view
        returns (bytes32 recordHash, uint64 registeredAt, bool exists)
    {
        Record storage r = records[keccak256(bytes(referenceId))];
        return (r.recordHash, r.registeredAt, r.registeredAt != 0);
    }

    /// True only if the ID is registered and the submitted hash matches.
    function verifyIncident(string calldata referenceId, bytes32 recordHash) external view returns (bool) {
        Record storage r = records[keccak256(bytes(referenceId))];
        return r.registeredAt != 0 && r.recordHash == recordHash;
    }
}
