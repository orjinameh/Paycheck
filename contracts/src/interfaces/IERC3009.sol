// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice EIP-3009 as implemented by FiatToken-style stablecoins such as tUSD8 on Aevum.
/// @dev receiveWithAuthorization must be called by `to`, which stops front-running of the signed transfer.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);
}
