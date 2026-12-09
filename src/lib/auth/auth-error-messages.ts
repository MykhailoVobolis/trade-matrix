export const registrationRestrictedMessage =
  "Registration is restricted. Contact the administrator to request access.";

export const accountBlockedMessage =
  "Your account is blocked. Contact the administrator.";

export const accessExpiredMessage =
  "Your access has expired. Contact the administrator to renew access.";

export type AuthErrorNotice = {
  title: string;
  message: string;
};

export function getOAuthAuthErrorNotice(code: string | null): AuthErrorNotice {
  switch (code?.toUpperCase()) {
    case "REGISTRATION_RESTRICTED":
      return {
        title: "Registration restricted",
        message: registrationRestrictedMessage,
      };
    case "ACCOUNT_BLOCKED":
      return {
        title: "Account access restricted",
        message: accountBlockedMessage,
      };
    case "ACCESS_EXPIRED":
      return {
        title: "Account access restricted",
        message: accessExpiredMessage,
      };
    case "ACCESS_RESTRICTED":
      return {
        title: "Account access restricted",
        message:
          "Access to the platform is restricted. Contact the administrator.",
      };
    default:
      return {
        title: "Sign-in failed",
        message: "We couldn't complete Google sign-in. Please try again.",
      };
  }
}
