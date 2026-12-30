/**
 * - Replacing equal-length bytes still changes the directory record. A removed file
 *   is missing even when the replacement has the same basename in another folder.
 * - The checksum supplied by the sender identifies the whole ZIP, not a member.
 * - Reject a torn archive and a snapshot over the read limit without reporting a match.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { checkDelivery, parseFile } from "../client/zip.js";
import { differences } from "../client/entries.js";

const bundle=(version,folder)=>zipSync({"readme.txt":strToU8(version),[folder+"/路线.csv"]:strToU8("A,B")},{level:0});

test("equal-size edit and moved file leave distinct directory changes and an unmet path",async()=>{
  const previous=await parseFile(new Blob([bundle("0.9","data")]));
  const next=await parseFile(new Blob([bundle("1.0","refs")]));
  const {added,removed,changed,examples}=differences(previous,next);
  assert.deepEqual([added,removed,changed],[1,1,1]);
  assert.ok(examples.some(line=>line.includes("readme.txt")));
  assert.deepEqual(checkDelivery(next,"readme.txt\ndata/路线.csv\nrefs/路线.csv","").missing,["data/路线.csv"]);
});

test("a sender's SHA-256 matches only the corresponding ZIP snapshot",async()=>{
  const zip=bundle("1.0","refs");
  const doc=await parseFile(new Blob([zip]));
  const hash=createHash("sha256").update(zip).digest("hex");
  assert.equal(checkDelivery(doc,"",hash.toUpperCase()).matches,true);
  assert.equal(checkDelivery(doc,"",createHash("sha256").update("1.0").digest("hex")).matches,false);
  assert.equal(checkDelivery(doc,"","").matches,null);
});

test("oversize and incomplete archives cannot become delivery records",async()=>{
  await assert.rejects(parseFile({size:25*1024*1024}),/24 MiB/);
  await assert.rejects(parseFile(new Blob([bundle("1.0","refs").slice(0,32)])));
});
