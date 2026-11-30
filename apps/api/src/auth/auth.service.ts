import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';
import { AppConfig } from '@photopi/config';
import { AuthUserDto, WorkspaceDto } from '@photopi/contracts';
import { slugify } from '@photopi/shared';
import { PrismaService } from '../prisma/prisma.service';
import { APP_CONFIG } from '../config/app-config.module';
import { LoginDto, RegisterDto } from './auth.dto';

export interface AuthResponse {
  accessToken: string;
  user: AuthUserDto;
  workspace?: WorkspaceDto;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const workspaceName = `${name}'s Workspace`;
    const workspaceSlug = `${slugify(workspaceName)}-${randomBytes(3).toString('hex')}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          name,
          passwordHash,
        },
      });

      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName,
          slug: workspaceSlug,
          ownerId: user.id,
          members: {
            create: {
              userId: user.id,
              role: 'OWNER',
            },
          },
        },
      });

      return { user, workspace };
    });

    const accessToken = this.signToken(result.user);

    return {
      accessToken,
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        avatarUrl: result.user.avatarUrl,
      },
      workspace: {
        id: result.workspace.id,
        name: result.workspace.name,
        slug: result.workspace.slug,
        role: 'OWNER',
        branding: {
          brandName: null,
          brandLogoUrl: null,
          brandPrimaryColor: null,
        },
        createdAt: result.workspace.createdAt.toISOString(),
      },
    };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const accessToken = this.signToken(user);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  async getMe(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    };
  }

  private signToken(user: { id: string; email: string; name: string }): string {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
      },
      this.config.jwtSecret,
      {
        expiresIn: this.config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
      },
    );
  }
}
