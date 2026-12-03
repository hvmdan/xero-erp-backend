import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { ApiKeysService } from '@/api-keys/api-keys.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/** Header carrying a machine-to-machine API key (alternative to a bearer token). */
const API_KEY_HEADER = 'x-api-key';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeys: ApiKeysService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers?.[API_KEY_HEADER];
    if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
      const principal = await this.apiKeys.authenticate(apiKey.trim());
      if (!principal) throw new UnauthorizedException('The API key is invalid, revoked or expired.');
      request.user = principal;
      return true;
    }

    return super.canActivate(context) as Promise<boolean>;
  }
}
