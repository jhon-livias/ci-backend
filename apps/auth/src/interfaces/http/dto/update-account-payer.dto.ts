import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class UpdateAccountPayerDto {
  @Matches(/^\d{8}$/u)
  documentNumber!: string;

  @IsString()
  @MaxLength(254)
  personalEmail!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(240)
  address!: string;
}
