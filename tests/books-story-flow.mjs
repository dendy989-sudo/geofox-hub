import test from "node:test";
import assert from "node:assert/strict";
import { LibrarySchema,makeBook,makeChapter } from "../lib/books/model.ts";
import { boardFor,defaultBoard,groupStory,newScene,reviewInfo,suggestedBeats,visualFor } from "../lib/books/story-flow.ts";

test("storyboard fields are optional and preserve the original manuscript and revision notes",()=>{
 const book=makeBook("Fiction",null,1,"dusk");
 const chapter={...makeChapter(1),body:"The door opened.\n\nA new path.",summary:"Arrival → Choice → Departure.",changes:"## Continuity\nKeep the timing."};
 book.chapters.push(chapter);
 assert.ok(LibrarySchema.safeParse({books:[book],series:[]}).success);
 const storyboard={...defaultBoard(chapter),part:"Part one",headline:"The new path",scenes:suggestedBeats(chapter)};
 const parsed=LibrarySchema.parse({books:[{...book,chapters:[{...chapter,storyboard}]}],series:[]});
 assert.equal(parsed.books[0].chapters[0].body,chapter.body);
 assert.equal(parsed.books[0].chapters[0].changes,chapter.changes);
 assert.equal(boardFor(parsed.books[0].chapters[0]).scenes.length,3);
 assert.equal(storyboard.scenes[1].summary,"Choice");
});
test("grouping follows reading order without modifying chapters",()=>{
 const a=makeChapter(1),b=makeChapter(2),c=makeChapter(3);
 const rows=[{chapter:{...a,storyboard:{...defaultBoard(a),part:"A"}},position:0},{chapter:{...b,storyboard:{...defaultBoard(b),part:"B"}},position:1},{chapter:{...c,storyboard:{...defaultBoard(c),part:"A"}},position:2}];
 assert.deepEqual(groupStory(rows).map(g=>g.label),["A","B","A"]);
 assert.equal(rows[0].chapter.id,a.id);
});
test("illustration styles are separate from canon and decision review",()=>{
 assert.equal(visualFor("An ancient crystal cavern"),"crystal");
 assert.equal(visualFor("A floating islands view"),"islands");
 const scene=newScene("A visit","The group arrives.");
 assert.equal(scene.review,"unreviewed");
 const chapter={...makeChapter(1),changes:"## Needs author decision\n• Choose a route."};
 assert.equal(reviewInfo(chapter).decisions.length,1);
 assert.equal(defaultBoard(chapter).review,"unreviewed");
});
