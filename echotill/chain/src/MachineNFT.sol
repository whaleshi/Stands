// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IEcho, IMachineNFT, IMachineVault} from "./interfaces/IMachines.sol";

contract MachineNFT is ERC721, IMachineNFT, ReentrancyGuard {
    uint256 public constant MAX_MACHINES = 4096;
    uint256 public constant LIGHT_COST = 1 ether;

    enum Edition {
        Counter,
        Relay,
        Duplex,
        Vault,
        Archive
    }

    IMachineVault public immutable override vault;
    uint256 public totalLit;
    mapping(uint256 => uint256) public override ownershipVersion;
    mapping(uint256 => mapping(address => uint256)) public override tokenApprovalVersion;
    mapping(address => mapping(address => uint256)) public override operatorApprovalVersion;

    error InvalidVault();
    error MarketNotBound();
    error InvalidMachine();
    error SoldOut();
    error InvalidBurn();

    event MachineLit(uint256 indexed machineId, address indexed minter, Edition edition, uint16 weight);
    event TokenApprovalRevoked(uint256 indexed machineId, address indexed approved);
    event OperatorApprovalRevoked(address indexed owner, address indexed operator);

    constructor(IMachineVault vault_) ERC721("Echotill Machine", "TILL") {
        if (address(vault_).code.length == 0) revert InvalidVault();
        vault = vault_;
    }

    function approve(address to, uint256 id) public override(ERC721, IERC721) {
        address previous = getApproved(id);
        super.approve(to, id);
        if (previous != address(0) && previous != to) {
            ++tokenApprovalVersion[id][previous];
            emit TokenApprovalRevoked(id, previous);
        }
    }

    function setApprovalForAll(address operator, bool approved) public override(ERC721, IERC721) {
        address owner = _msgSender();
        bool revoked = !approved && isApprovedForAll(owner, operator);
        super.setApprovalForAll(operator, approved);
        if (revoked) {
            ++operatorApprovalVersion[owner][operator];
            emit OperatorApprovalRevoked(owner, operator);
        }
    }

    function light() external nonReentrant returns (uint256 id) {
        IEcho token = vault.echo();
        if (address(token) == address(0)) revert MarketNotBound();
        id = totalLit + 1;
        if (id > MAX_MACHINES) revert SoldOut();

        uint256 supply = token.totalSupply();
        uint256 balance = token.balanceOf(msg.sender);
        token.burnFrom(msg.sender, LIGHT_COST);
        if (
            supply < LIGHT_COST || balance < LIGHT_COST || token.totalSupply() != supply - LIGHT_COST
                || token.balanceOf(msg.sender) != balance - LIGHT_COST
        ) revert InvalidBurn();

        totalLit = id;
        _safeMint(msg.sender, id);
        emit MachineLit(id, msg.sender, editionOf(id), weightOf(id));
    }

    function editionOf(uint256 id) public pure returns (Edition) {
        if (id == 0 || id > MAX_MACHINES) revert InvalidMachine();
        // This permutation matches the published machine catalog and fixes each edition's supply.
        uint256 rank = ((id - 1) * 2285 + 3352) % MAX_MACHINES;
        if (rank < 2048) return Edition.Counter;
        if (rank < 3072) return Edition.Relay;
        if (rank < 3712) return Edition.Duplex;
        if (rank < 4032) return Edition.Vault;
        return Edition.Archive;
    }

    function weightOf(uint256 id) public pure returns (uint16) {
        uint16[5] memory weights = [uint16(100), 125, 175, 200, 300];
        return weights[uint256(editionOf(id))];
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        (string memory model, string memory rarity, string memory image) = _editionMetadata(editionOf(id));
        string memory serial = Strings.toString(id);
        string memory attributes = string.concat(
            '[{"trait_type":"Machine","value":"',
            model,
            '"},{"trait_type":"Rarity","value":"',
            rarity,
            '"},{"trait_type":"Reward Weight","value":"',
            _formatWeight(weightOf(id)),
            '"}]'
        );
        string memory json = string.concat(
            '{"name":"Echotill #',
            _serialPrefix(id),
            serial,
            '","description":"A lit Echotill machine on Elysium.","image":"',
            image,
            '","external_url":"https://echotill.xyz/m/',
            serial,
            '","attributes":',
            attributes,
            "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function _update(address to, uint256 id, address auth) internal override returns (address previousOwner) {
        previousOwner = super._update(to, id, auth);
        if (previousOwner != address(0)) ++ownershipVersion[id];
        if (previousOwner != to) vault.onMachineTransfer(id, previousOwner, to, weightOf(id));
    }

    function _serialPrefix(uint256 id) private pure returns (string memory) {
        if (id < 10) return "000";
        if (id < 100) return "00";
        if (id < 1000) return "0";
        return "";
    }

    function _formatWeight(uint16 weight) private pure returns (string memory) {
        uint16 fraction = weight % 100;
        return
            string.concat(Strings.toString(weight / 100), fraction < 10 ? ".0" : ".", Strings.toString(fraction), "x");
    }

    function _editionMetadata(Edition edition)
        private
        pure
        returns (string memory model, string memory rarity, string memory image)
    {
        if (edition == Edition.Counter) {
            return ("Counter", "Common", "ipfs://bafkreifrmrk3mtaxx7xrjuj4qtjgowlqem53sszfvh4aoepej7jcsiseyq");
        }
        if (edition == Edition.Relay) {
            return ("Relay", "Uncommon", "ipfs://bafkreicu3dklndopvocjknkpyht7lek2ab55g3mruutxzjtsr7dkwy5ddq");
        }
        if (edition == Edition.Duplex) {
            return ("Duplex", "Rare", "ipfs://bafkreidctpyi645numtbgvkw6exno2siii2t7w4vurvvubj52u345v6rgu");
        }
        if (edition == Edition.Vault) {
            return ("Vault", "Epic", "ipfs://bafkreib4t42d4g35oxbwa436hhoxsld7ywrx7vp6mpubuzxbpipmpdvhha");
        }
        return ("Archive", "Legendary", "ipfs://bafkreies6v24q3v5ueumvxkibe7uy3uswv7bnpwfxq73yzhkq2r65zqwoi");
    }
}
