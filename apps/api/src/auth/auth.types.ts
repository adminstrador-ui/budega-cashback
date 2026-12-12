export type Principal =
  | { kind: 'user'; sub: string; orgId: string; role: string }
  | { kind: 'operator'; sub: string; storeId: string; role: string }
  | { kind: 'customer'; sub: string };

export type PrincipalKind = Principal['kind'];
