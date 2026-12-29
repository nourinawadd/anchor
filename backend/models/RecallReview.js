import mongoose from 'mongoose';

// Every Recall Card answer (Got it / Forgot). `answerId` is the app's
// idempotency key and is unique per user, so the same answer sent twice is
// applied once. Also the history behind recall accuracy.
export const RECALL_RESULTS = ['GOT_IT', 'FORGOT'];

const StateSchema = new mongoose.Schema({
  step: Number, dueDay: String, retired: Boolean,
}, { _id: false });

const RecallReviewSchema = new mongoose.Schema({
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  cardId:   { type: mongoose.Schema.Types.ObjectId, ref: 'RecallCard', required: true },
  answerId: { type: String, required: true, maxlength: 64 },
  result:   { type: String, enum: RECALL_RESULTS, required: true },
  day:      { type: String, required: true },          // user's local day it was answered
  before:   { type: StateSchema, required: true },
  after:    { type: StateSchema, required: true },
}, { timestamps: true });

RecallReviewSchema.index({ userId: 1, answerId: 1 }, { unique: true });
RecallReviewSchema.index({ userId: 1, day: 1 });

export default mongoose.model('RecallReview', RecallReviewSchema);
