export class ProfileDto {
  user_id!: number;

  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;

  membership_type?: string; // Normal / Freelance / Legacy1000
  plan_id?: number;
  plan_validity?: Date;

  crypto_wallet?: string;
  crypto_exchange?: string;

  created_at?: Date;
  updated_at?: Date;
}
