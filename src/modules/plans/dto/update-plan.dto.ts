import { IsString, IsNumber, IsBoolean, IsOptional } from "class-validator";
import { Type } from "class-transformer";
import { PartialType } from "@nestjs/mapped-types";
import { CreateplanDto } from "./create-plan.dto";

export class UpdateplanDto extends PartialType(CreateplanDto) {}
