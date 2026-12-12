import {
  CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException,
  createParamDecorator, ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Principal, PrincipalKind } from './auth.types';

const KINDS = 'auth:kinds';
/** Restringe a rota a tipos de usuário: painel (user), caixa (operator), app (customer). */
export const Allow = (...kinds: PrincipalKind[]) => SetMetadata(KINDS, kinds);

export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().principal as Principal,
);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const kinds = this.reflector.getAllAndOverride<PrincipalKind[]>(KINDS, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (!kinds) return true;
    const req = ctx.switchToHttp().getRequest();
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (!token) throw new UnauthorizedException();
    let p: Principal;
    try {
      p = await this.jwt.verifyAsync<Principal>(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (!kinds.includes(p.kind)) throw new ForbiddenException();
    req.principal = p;
    return true;
  }
}
