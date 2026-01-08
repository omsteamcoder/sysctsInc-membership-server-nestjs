export class RegisterDto {
  name!: string;
  email!: string;
  role?: string;

  // Extended student fields
  fullName!: string;
  parentName!: string;
  gender!: string;
  dob!: string;
  mobile!: string;
  studyingClass!: string;
  school!: string;
  board!: string;
  district?: string;
}
