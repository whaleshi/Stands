// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

interface IEcho is IERC20Metadata {
    function burnFrom(address account, uint256 amount) external;
}

interface IMachineVault {
    function echo() external view returns (IEcho);
    function onMachineTransfer(uint256 id, address from, address to, uint16 weight) external;
}

interface IMachineNFT is IERC721 {
    function vault() external view returns (IMachineVault);
    function ownershipVersion(uint256 id) external view returns (uint256);
    function tokenApprovalVersion(uint256 id, address approved) external view returns (uint256);
    function operatorApprovalVersion(address owner, address operator) external view returns (uint256);
}
