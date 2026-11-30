import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SelectionDto,
  SelectionSessionDto,
  SelectionStateDto,
} from '@photopi/contracts';
import { SelectionSession } from '@photopi/database';
import { PrismaService } from '../prisma/prisma.service';
import { GalleryService } from '../gallery/gallery.service';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Injectable()
export class SelectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly galleryService: GalleryService,
    private readonly workspacesService: WorkspacesService,
  ) {}

  async getOrCreateSession(
    albumId: string,
    sessionId?: string,
  ): Promise<SelectionSession> {
    if (sessionId) {
      const session = await this.prisma.selectionSession.findFirst({
        where: { id: sessionId, albumId },
      });
      if (session) return session;
    }

    return this.prisma.selectionSession.create({
      data: { albumId, status: 'DRAFT' },
    });
  }

  async selectPhoto(
    albumId: string,
    photoId: string,
    sessionId?: string,
  ): Promise<{ selection: SelectionDto; sessionId: string }> {
    // Validate photo belongs to album
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, albumId },
    });
    if (!photo) {
      throw new NotFoundException('Photo not found in this album');
    }

    const session = await this.getOrCreateSession(albumId, sessionId);

    if (session.status === 'SUBMITTED') {
      throw new ConflictException(
        'Cannot modify a submitted selection session',
      );
    }

    const selection = await this.prisma.selection.upsert({
      where: { sessionId_photoId: { sessionId: session.id, photoId } },
      update: { status: 'SELECTED' },
      create: { sessionId: session.id, photoId, status: 'SELECTED' },
    });

    return {
      selection: {
        id: selection.id,
        sessionId: selection.sessionId,
        photoId: selection.photoId,
        status: selection.status as 'SELECTED' | 'REJECTED',
        createdAt: selection.createdAt.toISOString(),
      },
      sessionId: session.id,
    };
  }

  async unselectPhoto(
    albumId: string,
    photoId: string,
    sessionId: string,
  ): Promise<void> {
    const session = await this.prisma.selectionSession.findFirst({
      where: { id: sessionId, albumId },
    });

    if (!session) {
      throw new NotFoundException('Selection session not found');
    }

    if (session.status === 'SUBMITTED') {
      throw new ConflictException(
        'Cannot modify a submitted selection session',
      );
    }

    await this.prisma.selection.deleteMany({
      where: { sessionId, photoId },
    });
  }

  async getSessionState(
    albumId: string,
    sessionId: string,
  ): Promise<SelectionStateDto> {
    const session = await this.prisma.selectionSession.findFirst({
      where: { id: sessionId, albumId },
      include: {
        selections: {
          where: { status: 'SELECTED' },
        },
      },
    });

    if (!session) {
      // Return empty state for new clients
      return {
        sessionId,
        status: 'DRAFT',
        totalSelected: 0,
        items: [],
      };
    }

    return {
      sessionId: session.id,
      status: session.status as 'DRAFT' | 'SUBMITTED',
      totalSelected: session.selections.length,
      items: session.selections.map((s) => ({
        id: s.id,
        sessionId: s.sessionId,
        photoId: s.photoId,
        status: s.status as 'SELECTED' | 'REJECTED',
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }

  async submitSession(
    albumId: string,
    sessionId: string,
    clientName?: string,
    clientEmail?: string,
  ): Promise<SelectionSessionDto> {
    const session = await this.prisma.selectionSession.findFirst({
      where: { id: sessionId, albumId },
      include: { selections: { where: { status: 'SELECTED' } } },
    });

    if (!session) {
      throw new NotFoundException('Selection session not found');
    }

    if (session.status === 'SUBMITTED') {
      throw new ConflictException('Session has already been submitted');
    }

    const updated = await this.prisma.selectionSession.update({
      where: { id: sessionId },
      data: {
        status: 'SUBMITTED',
        submittedAt: new Date(),
        ...(clientName !== undefined && { clientName }),
        ...(clientEmail !== undefined && { clientEmail }),
      },
      include: { selections: { where: { status: 'SELECTED' } } },
    });

    return {
      sessionId: updated.id,
      albumId: updated.albumId,
      clientName: updated.clientName,
      clientEmail: updated.clientEmail,
      status: updated.status as 'DRAFT' | 'SUBMITTED',
      totalSelected: updated.selections.length,
      submittedAt: updated.submittedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async listAlbumSessions(
    albumId: string,
    userId: string,
  ): Promise<SelectionSessionDto[]> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
      select: { workspaceId: true },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    const sessions = await this.prisma.selectionSession.findMany({
      where: { albumId },
      include: {
        selections: { where: { status: 'SELECTED' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return sessions.map((s) => ({
      sessionId: s.id,
      albumId: s.albumId,
      clientName: s.clientName,
      clientEmail: s.clientEmail,
      status: s.status as 'DRAFT' | 'SUBMITTED',
      totalSelected: s.selections.length,
      submittedAt: s.submittedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  async exportSelections(
    albumId: string,
    format: string,
    userId: string,
  ): Promise<{ data: string; contentType: string; filename: string }> {
    const album = await this.prisma.album.findUnique({
      where: { id: albumId },
      select: { workspaceId: true, name: true },
    });

    if (!album) {
      throw new NotFoundException('Album not found');
    }

    await this.workspacesService.assertMembership(userId, album.workspaceId);

    const sessions = await this.prisma.selectionSession.findMany({
      where: { albumId, status: 'SUBMITTED' },
      include: {
        selections: {
          where: { status: 'SELECTED' },
          include: { photo: true },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    if (format === 'csv') {
      const rows: string[] = [
        'filename,originalName,sessionId,clientName,clientEmail,submittedAt',
      ];

      for (const session of sessions) {
        for (const sel of session.selections) {
          const csvRow = [
            JSON.stringify(sel.photo.filename),
            JSON.stringify(sel.photo.filename),
            JSON.stringify(session.id),
            JSON.stringify(session.clientName ?? ''),
            JSON.stringify(session.clientEmail ?? ''),
            JSON.stringify(session.submittedAt?.toISOString() ?? ''),
          ].join(',');
          rows.push(csvRow);
        }
      }

      return {
        data: rows.join('\n'),
        contentType: 'text/csv',
        filename: `selections-${albumId}.csv`,
      };
    }

    // JSON format
    const result = {
      albumId,
      exportedAt: new Date().toISOString(),
      sessions: sessions.map((s) => ({
        sessionId: s.id,
        clientName: s.clientName,
        clientEmail: s.clientEmail,
        submittedAt: s.submittedAt?.toISOString() ?? null,
        selections: s.selections.map((sel) => ({
          photoId: sel.photoId,
          filename: sel.photo.filename,
        })),
      })),
    };

    return {
      data: JSON.stringify(result, null, 2),
      contentType: 'application/json',
      filename: `selections-${albumId}.json`,
    };
  }
}
