import mongoose from 'mongoose';

// Recall Cards (docs/gamification.md §3 + "Build decisions → Recall Cards").
// One card per completed Study session: the user's note is the answer, the
// front is the AI's question, the user's edit of it, or the "What did you
// learn in …?" prompt. The schedule fields are written only by
// services/recall/cardService.js; separate from the SM-2 review queue.

export const NOTE_MAX_LEN  = 300;
export const FRONT_MAX_LEN = 300;
export const RECALL_STEPS  = [1, 3, 7];                 // days after creation
export const FRONT_SOURCES = ['AI', 'EDITED', 'NOTE'];

const RecallCardSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The session it came from. Kept when that session is deleted, so the
  // session's name and day are copied onto the card.
  sessionId:   { type: mongoose.Schema.Types.ObjectId, required: true },
  sessionName: { type: String, required: true },
  sessionDay:  { type: String, required: true },        // YYYY-MM-DD, the session's local day

  note:        { type: String, required: true, maxlength: NOTE_MAX_LEN },
  front:       { type: String, required: true, maxlength: FRONT_MAX_LEN },
  frontSource: { type: String, enum: FRONT_SOURCES, required: true },
  // The AI's question, or null when the AI wasn't available (the fallback front was used).
  aiQuestion:  { type: String, default: null },

  // Schedule, in the user's local days.
  createdDay: { type: String, required: true },          // YYYY-MM-DD
  step:       { type: Number, enum: RECALL_STEPS, default: 1 },
  dueDay:     { type: String, required: true },          // YYYY-MM-DD
  retiredAt:    { type: Date, default: null },           // left the schedule (7-day Got it)
  rememberedAt: { type: Date, default: null },           // counts toward Sharp Memory
  // Bumped on every answer: schedule updates are conditional on it.
  version: { type: Number, default: 0 },
  // The answer that last moved the schedule, saved in the same write, so the
  // same answer sent twice at once is recognised before its log entry exists.
  lastAnswer: {
    type: new mongoose.Schema({ id: String, result: String, day: String }, { _id: false }),
    default: null,
  },
}, { timestamps: true });

// One card per session.
RecallCardSchema.index({ userId: 1, sessionId: 1 }, { unique: true });
// Due cards, oldest first.
RecallCardSchema.index({ userId: 1, retiredAt: 1, dueDay: 1, createdAt: 1 });

RecallCardSchema.statics.toRecord = function (doc) {
  return {
    id:          doc._id.toString(),
    sessionId:   doc.sessionId.toString(),
    sessionName: doc.sessionName,
    sessionDay:  doc.sessionDay,
    front:       doc.front,
    back:        doc.note,
    frontSource: doc.frontSource,
    aiQuestion:  doc.aiQuestion ?? null,
    step:        doc.step,
    createdDay:  doc.createdDay,
    dueDay:      doc.retiredAt ? null : doc.dueDay,
    retired:     Boolean(doc.retiredAt),
    remembered:  Boolean(doc.rememberedAt),
  };
};

export default mongoose.model('RecallCard', RecallCardSchema);
