import { Body, Controller, Get, NotFoundException, Post, Res, UseFilters, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { UserEntity } from './user.entity';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DecodedToken } from 'src/common/token.decorator';
import { AppUserService } from './user.service';
import { AppHttpCode } from 'src/common/app-enums';
import { assertOwnOperation, OwnDocument, ownUpdate } from './user-self-operation';
import { AllExceptionsHandler } from 'src/common/exception-hanlder.filter';
import { AppToken, AuthGuard } from '@dataclouder/nest-auth';
import { AppGuard } from '@dataclouder/nest-core';
import { EntityController, OperationDto } from '@dataclouder/nest-mongo';
import { UserEntityRoutesGuard } from '@dataclouder/nest-users';

@ApiTags('user')
@ApiBearerAuth()
// The inherited entity routes reach the whole `users` collection, claims included: admins only.
@UseGuards(AppGuard, AuthGuard, UserEntityRoutesGuard)
@Controller('api/user')
@UseFilters(AllExceptionsHandler)
export class UserController extends EntityController<UserEntity> {
  constructor(
    @InjectModel(UserEntity.name) private userModel: Model<UserEntity>,
    private userService: AppUserService
  ) {
    super(userService);
  }

  // This is replace by the one in init.controller
  @Get('/logged')
  async getLoggedUserDataOrRegister(@DecodedToken() token: AppToken, @Res({ passthrough: true }) res): Promise<any> {
    console.log('Getting user Data', token.uid);
    const user = await this.userService.findUserByEmail(token.email);

    if (user) {
      return user;
    } else {
      res.status(AppHttpCode.GoodRefreshToken);
      const user = await this.userService.registerWithToken(token);
      return user;
    }
  }

  @OwnDocument()
  @Post('operation')
  @ApiOperation({
    summary: 'Read or update your own user',
    description: 'Only findOne and partialUpdate, on personalData, settings, urlPicture and assets.',
  })
  override async executeOperation(@Body() operation: OperationDto, @DecodedToken() token?: AppToken): Promise<any> {
    // Without an email `findOne({ email: undefined })` could match anyone.
    const me = token?.email ? await this.userService.findUserByEmail(token.email) : null;
    if (!me) throw new NotFoundException('No se encontró tu usuario.');
    assertOwnOperation(operation?.action, operation?.query, [String(me._id), me.id].filter(Boolean));
    if (operation.action === 'findOne') {
      return this.userService.executeOperation({ action: 'findOne', query: { _id: me._id }, projection: operation.projection });
    }
    return this.userService.partialUpdate(String(me._id), ownUpdate(operation.payload));
  }
}
