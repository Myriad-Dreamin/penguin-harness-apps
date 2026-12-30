/**
 * - When a message includes a blank line and distinct reply address, a selected
 *   task keeps its original line number and doesn't pick up the preceding text.
 * - Two cards share a mailbox. Excluding one from a copy keeps the other's
 *   unlisted fields, without silently merging or rewriting the original.
 * - Only overlapping, busy meetings in the same clock produce a warning;
 *   a meeting that starts as the previous one ends fits.
 */
import test from "node:test";
import assert from "node:assert/strict";
import ICAL from "ical.js";
import { mailEntries } from "../client/email.js";
import { calendarEntries, contactCopy } from "../client/calendar.js";

const bytes = source => new TextEncoder().encode(source);

test("the mail task cites its decoded line and the header shows where to reply",async()=>{
  const rows = await mailEntries(bytes("Subject: Hall\nFrom: news@example.invalid\nReply-To: desk@example.invalid\n\nOther work\n\nBring keys\n"));
  assert.match(rows[0].body,/desk@example\.invalid/);
  assert.equal(rows[2].anchor,"#message&line=3");
  assert.equal(rows[2].body,"Bring keys");
});

test("a shared address prompts review but only the chosen card is excluded",()=>{
  const original = calendarEntries(bytes(
    "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Old\r\nEMAIL:desk@example.invalid\r\nEND:VCARD\r\n"+
    "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:New\r\nEMAIL:Desk@example.invalid\r\nNOTE:North door\r\nEND:VCARD\r\n"
  ),true);
  assert.deepEqual(original.map(row=>row.peer),[2,1]);
  const copy = contactCopy(original,new Set([0]));
  assert.deepEqual(calendarEntries(bytes(copy),true).map(row=>row.title),["New"]);
  assert.equal(new ICAL.Component(ICAL.parse(copy)).getFirstPropertyValue("note"),"North door");
  assert.equal(original[0].anchor,"#contact=1");
});

test("an unsorted calendar flags conflicting intervals, not adjacent or cancelled events",()=>{
  const rows = calendarEntries(bytes(
    "BEGIN:VCALENDAR\nVERSION:2.0\n"+
    "BEGIN:VEVENT\nDTSTART:20270402T093000Z\nDTEND:20270402T100000Z\nEND:VEVENT\n"+
    "BEGIN:VEVENT\nDTSTART:20270402T090000Z\nDTEND:20270402T094500Z\nEND:VEVENT\n"+
    "BEGIN:VEVENT\nDTSTART:20270402T100000Z\nDTEND:20270402T103000Z\nEND:VEVENT\n"+
    "BEGIN:VEVENT\nSTATUS:CANCELLED\nDTSTART:20270402T090000Z\nDTEND:20270402T110000Z\nEND:VEVENT\n"+
    "BEGIN:VEVENT\nDTSTART;TZID=Asia/Shanghai:20270402T090000\nDTEND;TZID=Asia/Shanghai:20270402T110000\nEND:VEVENT\n"+
    "END:VCALENDAR\n"
  ),false);
  assert.deepEqual(rows.map(row=>row.peer),[2,1,undefined,undefined,undefined]);
});
