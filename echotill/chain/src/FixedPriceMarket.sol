// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IMachineNFT} from "./interfaces/IMachines.sol";

contract FixedPriceMarket is ReentrancyGuard {
    uint64 public constant DEFAULT_LISTING_TERM = 7 days;
    uint64 public constant MAX_LISTING_TERM = 30 days;

    struct Listing {
        address seller;
        uint64 expiresAt;
        uint256 price;
        uint256 nonce;
        uint256 ownershipVersion;
    }

    struct ApprovalVersions {
        uint256 token;
        uint256 operator;
    }

    IMachineNFT public immutable machineNFT;
    mapping(uint256 => Listing) public listings;
    mapping(uint256 => ApprovalVersions) private listingApproval;
    mapping(uint256 => uint256) private lastNonce;
    mapping(address => uint256) public proceedsOf;
    mapping(address => uint256) public claimedProceedsOf;

    error InvalidMachine();
    error Unauthorized();
    error InvalidListing();
    error InvalidPrice();
    error InvalidExpiry();
    error MissingApproval();
    error InvalidRecipient();
    error NoProceeds();

    event Listed(
        uint256 indexed machineId, address indexed seller, uint256 indexed nonce, uint256 price, uint64 expiresAt
    );
    event Canceled(uint256 indexed machineId, address indexed seller, uint256 indexed nonce);
    event Purchased(
        uint256 indexed machineId, address indexed seller, address indexed buyer, uint256 nonce, uint256 price
    );
    event ProceedsWithdrawn(address indexed seller, address indexed recipient, uint256 amount);

    constructor(IMachineNFT machine_) {
        if (address(machine_).code.length == 0) revert InvalidMachine();
        machineNFT = machine_;
    }

    function list(uint256 id, uint256 price, uint64 expiresAt) external nonReentrant returns (uint256 nonce) {
        if (machineNFT.ownerOf(id) != msg.sender) revert Unauthorized();
        if (price == 0) revert InvalidPrice();
        if (expiresAt == 0) expiresAt = uint64(block.timestamp + DEFAULT_LISTING_TERM);
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_LISTING_TERM) revert InvalidExpiry();
        if (!_isApproved(id, msg.sender)) revert MissingApproval();

        nonce = ++lastNonce[id];
        listings[id] = Listing({
            seller: msg.sender,
            expiresAt: expiresAt,
            price: price,
            nonce: nonce,
            ownershipVersion: machineNFT.ownershipVersion(id)
        });
        listingApproval[id] = ApprovalVersions({
            token: machineNFT.tokenApprovalVersion(id, address(this)),
            operator: machineNFT.operatorApprovalVersion(msg.sender, address(this))
        });
        emit Listed(id, msg.sender, nonce, price, expiresAt);
    }

    function cancel(uint256 id) external nonReentrant {
        Listing memory listing = listings[id];
        if (listing.seller != msg.sender) revert Unauthorized();
        delete listings[id];
        delete listingApproval[id];
        emit Canceled(id, msg.sender, listing.nonce);
    }

    function isListingActive(uint256 id) external view returns (bool) {
        return _isActive(id, listings[id]);
    }

    function buy(uint256 id, uint256 expectedNonce, uint256 expectedPrice) external payable nonReentrant {
        Listing memory listing = listings[id];
        if (listing.nonce != expectedNonce || msg.sender == listing.seller || !_isActive(id, listing)) {
            revert InvalidListing();
        }
        if (expectedPrice != listing.price || msg.value != listing.price) revert InvalidPrice();

        delete listings[id];
        delete listingApproval[id];
        proceedsOf[listing.seller] += listing.price;
        machineNFT.safeTransferFrom(listing.seller, msg.sender, id);
        emit Purchased(id, listing.seller, msg.sender, listing.nonce, listing.price);
    }

    function withdrawProceeds(address payable recipient) external nonReentrant returns (uint256 amount) {
        if (recipient == address(0)) revert InvalidRecipient();
        amount = proceedsOf[msg.sender];
        if (amount == 0) revert NoProceeds();
        delete proceedsOf[msg.sender];
        claimedProceedsOf[msg.sender] += amount;
        Address.sendValue(recipient, amount);
        emit ProceedsWithdrawn(msg.sender, recipient, amount);
    }

    function _isActive(uint256 id, Listing memory listing) private view returns (bool) {
        ApprovalVersions storage versions = listingApproval[id];
        return listing.seller != address(0) && block.timestamp < listing.expiresAt
            && machineNFT.ownerOf(id) == listing.seller && machineNFT.ownershipVersion(id) == listing.ownershipVersion
            && machineNFT.tokenApprovalVersion(id, address(this)) == versions.token
            && machineNFT.operatorApprovalVersion(listing.seller, address(this)) == versions.operator
            && _isApproved(id, listing.seller);
    }

    function _isApproved(uint256 id, address seller) private view returns (bool) {
        return machineNFT.getApproved(id) == address(this) || machineNFT.isApprovedForAll(seller, address(this));
    }
}
