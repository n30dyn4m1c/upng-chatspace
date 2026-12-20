// OPTIONAL and NOT DEPLOYED. The app runs on the free Spark plan, where
// Firestore rules enforce everything (access, privacy, rate limits) and a TTL
// policy deletes expired docs. These functions need the Blaze plan. They are
// kept as a ready-made extra layer if the project ever moves to Blaze:
//   firebase deploy --only functions
import { setGlobalOptions, logger } from 'firebase-functions'
import { onSchedule } from 'firebase-functions/scheduler'
import { onDocumentCreated } from 'firebase-functions/firestore'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp, type WriteBatch } from 'firebase-admin/firestore'

initializeApp()
const db = getFirestore()

setGlobalOptions({ maxInstances: 2 })

const FLOOD_WINDOW_MS = 10 * 60 * 1000
const FLOOD_LIMIT = 100

/**
 * Hourly sweep of expired messages. On Spark, the TTL policy on
 * `messages.expiresAt` does this instead (DEPLOYMENT.md).
 */
export const scheduledCleanup = onSchedule('every 60 minutes', async () => {
  const expired = await db
    .collection('messages')
    .where('expiresAt', '<', Timestamp.now())
    .limit(5000)
    .get()
  if (expired.empty) return

  // Firestore batches hold at most 500 writes
  const batches: WriteBatch[] = []
  expired.docs.forEach((doc, i) => {
    if (i % 500 === 0) batches.push(db.batch())
    batches[batches.length - 1].delete(doc.ref)
  })
  await Promise.all(batches.map((b) => b.commit()))
  logger.info(`Deleted ${expired.size} expired messages`)
})

/**
 * Flood detection: more than FLOOD_LIMIT messages from one handle in
 * FLOOD_WINDOW_MS bans the account behind it and deletes the message.
 *
 * Messages carry no uid. The author is resolved through the admin-only
 * `handles` mapping, which the rules guarantee points at the poster. The rules
 * already cap a user at one message per 2 s, so this only catches sustained
 * flooding. The query needs the (handle ASC, timestamp ASC) composite index
 * in firestore.indexes.json.
 */
export const onMessageCreate = onDocumentCreated('messages/{messageId}', async (event) => {
  const snap = event.data
  if (!snap) return
  const handle = snap.get('handle') as string | undefined
  if (!handle) return

  const mapping = await db.doc(`handles/${handle}`).get()
  const uid = mapping.get('uid') as string | undefined
  if (!uid) return

  const recent = await db
    .collection('messages')
    .where('handle', '==', handle)
    .where('timestamp', '>', Timestamp.fromMillis(Date.now() - FLOOD_WINDOW_MS))
    .count()
    .get()
  const count = recent.data().count

  if (count > FLOOD_LIMIT) {
    await Promise.all([db.doc(`users/${uid}`).update({ banned: true }), snap.ref.delete()])
    logger.warn(`Banned the holder of ${handle} for flooding (${count} messages in 10 min)`)
  }
})
