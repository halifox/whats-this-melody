import { z } from "zod";

const artistOrAlbum = z.looseObject({ id: z.string().optional().catch(undefined), name: z.string() });

const trackSchema = z.object({
  id: z.string(),
  title: z.string(),
  artists: z.array(artistOrAlbum),
  aliases: z.array(z.string()).optional().catch(undefined),
  album: artistOrAlbum.optional().catch(undefined),
  cover: z.string().optional().catch(undefined),
  duration: z.number().optional().catch(undefined),
  source: z.string().optional().catch(undefined),
  url: z.string().optional().catch(undefined),
  mvId: z.string().optional().catch(undefined),
  playlistId: z.string().optional().catch(undefined),
  commentId: z.string().optional().catch(undefined),
  commentType: z.number().optional().catch(undefined),
  replayGain: z.looseObject({ track: z.number().optional().catch(undefined), album: z.number().optional().catch(undefined) }).optional().catch(undefined),
});

export type PlayerTrack = z.infer<typeof trackSchema>;

export const playerTrackSchema: z.ZodType<PlayerTrack> = trackSchema.loose();
