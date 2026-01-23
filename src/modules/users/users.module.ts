import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { UsersResolver } from './users.resolver';
import { EmailModule } from '../email/email.module';
import { ProfileModule } from '../profile/profile.module';
import { RolesModule } from '../roles/roles.module';

@Module({
  imports: [EmailModule, ProfileModule, RolesModule,EmailModule],
  controllers: [UsersController],
  providers: [
    UsersService, 
    UsersResolver,
  ],
  exports: [UsersService],
})
export class UsersModule {}