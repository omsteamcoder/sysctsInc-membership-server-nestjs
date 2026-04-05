import { IsNumber, Min } from "class-validator";

export class ExtendMembershipDto {
  @IsNumber()
  userId!: number;

  @IsNumber()
  @Min(1)
  months!: number;
}