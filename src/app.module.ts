import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';

import { AgentCardsModule, ConversationRuleModule, SceneCardModule } from '@dataclouder/nest-agent-cards';
import { SceneCardService } from '@dataclouder/nest-agent-cards/scene-card/services/scene-card.service';
import { NestAuthModule } from '@dataclouder/nest-auth';
import { NestAnalyticsModule } from '@dataclouder/nest-analytics';
import { NestPaymentsModule } from '@dataclouder/nest-payments';
import { KnowledgeSystemModule } from '@dataclouder/nest-knowledge';
import { LessonsModule } from '@dataclouder/nest-lessons';
import { NestCoreModule } from '@dataclouder/nest-core';
import { RoleplayModule, RoleplayQuotaService } from '@dataclouder/nest-roleplay';

import { AppController } from './app.controller';
import envVariables from './config/environment';
import { AccessGuard, ENTITY_FIREWALL } from './common/access.guard';
import { UserModule } from './user/user.module';

import { GenericModule } from './generic/generic.module';
import { NestAiServicesSdkModule } from '@dataclouder/nest-ai-services-sdk';
import { NestUsersModule } from '@dataclouder/nest-users';
import { InitModule } from './init/init.module';
import { DCMongoDBModule } from '@dataclouder/nest-mongo';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { NestStorageModule } from '@dataclouder/nest-storage';
import { templatePaymentsOptions } from './payments/payments.config';
import { templateRoleplayOptions } from './roleplay/roleplay.config';

@Module({
  imports: [
    ConfigModule.forRoot({ load: [envVariables], isGlobal: true }),
    DCMongoDBModule.forRoot({ options: () => ENTITY_FIREWALL }),
    GenericModule,
    EventEmitterModule.forRoot(),
    UserModule,
    NestCoreModule,
    AgentCardsModule,
    SceneCardModule,
    KnowledgeSystemModule,
    LessonsModule,
    NestAuthModule.forRoot({
      firebase: false,
      localJwt: {
        secret: process.env.JWT_SECRET,
        appName: process.env.APP_NAME || 'Startup Template',
        fromEmail: process.env.AUTH_FROM_EMAIL,
        resendApiKey: process.env.RESEND_API_KEY,
        googleClientIds: (process.env.GOOGLE_CLIENT_ID || '')
          .split(',')
          .map(s => s.trim())
          .filter(Boolean),
        cookieSameSite: (process.env.COOKIE_SAME_SITE as 'Lax' | 'Strict' | 'None') || 'Lax',
        cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
        cookieDomain: process.env.COOKIE_DOMAIN || undefined,
      },
    }),
    NestUsersModule,
    NestAnalyticsModule.forRoot({
      appId: process.env.APP_ID || 'startup-template',
    }),
    NestPaymentsModule.forRoot(templatePaymentsOptions),
    InitModule,
    ConversationRuleModule,
    RoleplayModule.forRootAsync({
      imports: [SceneCardModule],
      inject: [RoleplayQuotaService, SceneCardService],
      useFactory: templateRoleplayOptions,
    }),
    NestStorageModule,
    NestAiServicesSdkModule.forRoot({
      apiBaseUrl: process.env.AI_SERVICES_HOST || 'https://api.dataclouder.com',
      apiKey: process.env.AI_SERVICES_API_KEY || '',
    }),
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
