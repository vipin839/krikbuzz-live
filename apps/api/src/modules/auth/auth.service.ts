import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import type { AuthResponse, PublicUser, Role } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { users } from '../../database/schema.js';
import { HttpError, isUniqueViolation } from '../../utils/errors.js';

type UserRow = typeof users.$inferSelect;

export interface TokenClaims {
  sub: string;
  role: Role;
  name: string;
}

export function toPublicUser(u: UserRow): PublicUser {
  return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt.toISOString() };
}


export class AuthService {
  /** Hash compared against when the email is unknown, at the same cost as real hashes, so
   *  "no such user" and "wrong password" take the same time. */
  private readonly dummyHash: string;

  constructor(
    private db: Db,
    private opts: { jwtSecret: string; jwtExpiresIn: string; bcryptRounds: number },
  ) {
    this.dummyHash = bcrypt.hashSync('not-a-real-password-krikbuzz', opts.bcryptRounds);
  }

  sign(u: UserRow): string {
    const claims: TokenClaims = { sub: u.id, role: u.role, name: u.name };
    return jwt.sign(claims, this.opts.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: this.opts.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });
  }

  verify(token: string): TokenClaims {
    const decoded = jwt.verify(token, this.opts.jwtSecret, { algorithms: ['HS256'] });
    if (typeof decoded !== 'object' || typeof decoded.sub !== 'string') throw new Error('bad token');
    return { sub: decoded.sub, role: decoded.role === 'admin' ? 'admin' : 'fan', name: String(decoded.name ?? '') };
  }

  /** Public signup always creates a fan. The role is never read from the request. */
  async signup(input: { email: string; password: string; name: string }): Promise<AuthResponse> {
    const passwordHash = await bcrypt.hash(input.password, this.opts.bcryptRounds);
    try {
      const [u] = await this.db
        .insert(users)
        .values({ email: input.email.toLowerCase(), name: input.name, passwordHash, role: 'fan' })
        .returning();
      return { token: this.sign(u!), user: toPublicUser(u!) };
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      throw err;
    }
  }

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const [u] = await this.db.select().from(users).where(eq(users.email, input.email.toLowerCase()));
    const ok = await bcrypt.compare(input.password, u?.passwordHash ?? this.dummyHash);
    if (!u || !ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    return { token: this.sign(u), user: toPublicUser(u) };
  }

  async getUser(id: string): Promise<UserRow | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.id, id));
    return u;
  }

  /** Create or update a bootstrap account (admin or demo fan) from environment variables. */
  async upsertAccount(input: { email: string; password: string; name: string; role: Role }): Promise<void> {
    const passwordHash = await bcrypt.hash(input.password, this.opts.bcryptRounds);
    await this.db
      .insert(users)
      .values({ email: input.email.toLowerCase(), name: input.name, passwordHash, role: input.role })
      .onConflictDoUpdate({
        target: users.email,
        set: { passwordHash, role: input.role, updatedAt: new Date() },
      });
  }
}
