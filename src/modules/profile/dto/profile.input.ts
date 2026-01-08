export class ProfileInput {
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;

  membership_type?: string; // Normal / Freelance / Legacy1000
  package_id?: number;
  package_validity?: Date;

  crypto_wallet?: string;
  crypto_exchange?: string;
}
