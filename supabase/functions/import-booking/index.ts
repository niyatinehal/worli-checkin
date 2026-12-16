import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { db, sameSecret } from '../_shared/server.ts'

// Sent by the Gmail script in /gmail. It sends booking details only, never the email itself.
const email = { messageId: z.string().min(1).max(100), subject: z.string().max(300), receivedAt: z.iso.datetime() }
const code = z.string().regex(/^[A-Z0-9-]{4,20}$/)
const booking = {
  lastName: z.string().trim().min(1).max(80).optional(),
  checkIn: z.iso.date().optional(),
  checkOut: z.iso.date().optional(),
  adults: z.number().int().min(1).max(30).optional(),
  children: z.number().int().min(0).max(30).optional(),
}
const schema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('confirmed'), ...email, code, ...booking }),
  z.object({ kind: z.literal('changed'), ...email, code, ...booking }),
  z.object({ kind: z.literal('cancelled'), ...email, code }),
  z.object({ kind: z.literal('unreadable'), ...email, reason: z.string().max(300) }),
])

serve(schema, async (body, req) => {
  const secret = Deno.env.get('IMPORT_SECRET')
  if (!secret || !(await sameSecret(req.headers.get('x-import-secret') ?? '', secret))) {
    throw new HttpError(401, 'unauthorized', 'Not allowed.')
  }
  const report = async (reason: string) => {
    must(await db.from('import_problems').upsert(
      { message_id: body.messageId, subject: body.subject, received_at: body.receivedAt, reason },
      { onConflict: 'message_id', ignoreDuplicates: true }).select('id'))
    return { result: 'reported' }
  }
  if (body.kind === 'unreadable') return report(body.reason)

  const b: Partial<z.infer<z.ZodObject<typeof booking>>> = body.kind === 'cancelled' ? {} : body
  const { data: result, error } = await db.rpc('import_booking', {
    p_kind: body.kind, p_code: body.code, p_last_name: b.lastName ?? null, p_check_in: b.checkIn ?? null,
    p_check_out: b.checkOut ?? null, p_adults: b.adults ?? null, p_children: b.children ?? null,
  })
  // 23514: dates that can't be right, such as check-out before check-in.
  if (error?.code === '23514') return report(`The dates or guest count for ${body.code} look wrong.`)
  if (error) throw new Error(error.message)
  if (result === 'not_found' && body.kind !== 'cancelled') return report(`${body.code} isn't on the dashboard and the email didn't have all its details.`)
  return { result }
})
