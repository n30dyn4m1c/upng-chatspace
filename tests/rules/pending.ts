/**
 * TEMPORARY (M2 only): tests that fail against the pre-update rules are
 * listed here and run as `it.fails`, so the suite is green while proving the
 * holes exist. M3 rewrites the rules, empties this list and deletes the file.
 */
import { it as vitestIt } from 'vitest'

const FAILING_BEFORE_M3 = new Set<string>([
  '[P1 allow] an admin can resolve a handle to a uid',
  "[P1 deny] a non-admin can't list profiles",
  "[P1 deny] a normal user can't delete a mapping; an admin can",
  "[P1 deny] another user can't read someone's profile (email + handle)",
  '[P1 deny] exploit: read any profile to map a handle to an email',
  '[P10 allow] a UPNG user can file one under their own handle',
  '[P10 allow] a user can check whether they are an admin',
  '[P10 allow] an admin can ban and unban',
  '[P10 allow] an admin can list open ones, resolve and delete',
  '[P10 deny] rejects a uid',
  '[P2 allow] a uid-free message, batched with the rate-limit stamp, is accepted',
  '[P2 allow] any UPNG user can read a message, and it has no uid',
  "[P2 deny] a message can't carry the author's uid",
  '[P2 deny] exploit: post a message that stamps the stable uid',
  "[P3 deny] a look-alike domain can't list any collection",
  "[P3 deny] a non-UPNG account can't create a profile or a poll",
  "[P3 deny] a non-UPNG account can't list any collection",
  "[P3 deny] a non-UPNG account can't read a single message",
  "[P3 deny] an unverified UPNG address can't list any collection",
  '[P3 deny] exploit: a gmail.com account posts straight through the SDK',
  '[P4 allow] an unbanned user can post',
  '[P4 deny] exploit: a banned user keeps posting through the SDK',
  '[P5 allow] an expired mapping can be taken over',
  '[P5 allow] posting under your own live handle works',
  '[P5 allow] re-drawing your own live handle is fine',
  '[P5 allow] rotating to a free handle succeeds',
  '[P5 deny] exploit: fake a system notice',
  "[P5 deny] exploit: post under someone else's handle",
  '[P6 allow] exactly 140 characters and a 30-minute expiry are fine',
  '[P6 deny] exploit: an expiresAt already in the past (no lower bound)',
  '[P6 deny] exploit: backdated timestamp, pre-set reported flag and extra fields',
  "[P6 deny] messages can't be edited or deleted by clients",
  '[P7 allow] a clean poll, batched with the poll stamp, is accepted',
  '[P7 allow] a no vote works too, after other votes',
  '[P7 allow] a yes vote adds 1 and the caller’s own per-poll token',
  '[P7 deny] exploit: create a poll with stuffed counters and a year-long expiry',
  '[P7 deny] exploit: one vote that adds 50 to a counter',
  '[P7 deny] rejects a raw uid as the voter token',
  "[P7 deny] rejects the creator's uid (linkable)",
  "[P7 deny] you can't vote twice",
  '[P8 allow] a poll more than 5 minutes after the last is accepted',
  '[P8 allow] a send more than 2 s after the previous one is accepted',
  '[P8 deny] back-to-back sends: the second is rejected',
  '[P8 deny] exploit: flood three messages back to back',
  '[P9 allow] an old-shape profile can rotate to a mapped handle',
  '[P9 deny] exploit: rewrite your own email and createdAt',
  "[P9 deny] the owner can't add arbitrary fields",
  "[P9 deny] the owner can't rewrite createdAt",
  "[P9 deny] the owner can't rewrite their email",
  "[P9 deny] the owner can't set lastPostAt into the past to dodge the rate limit",
  "[P9 deny] the owner can't switch to a handle without a mapping",
  '[new-schema allow] first login creates the profile and its handle mapping together',
  "[new-schema deny] a profile can't be created without its handle mapping"
])

type Fn = () => Promise<unknown> | unknown

export function it(name: string, fn: Fn): void {
  if (FAILING_BEFORE_M3.has(name)) vitestIt.fails(name, fn)
  else vitestIt(name, fn)
}
