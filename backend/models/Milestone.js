import mongoose from 'mongoose';

// One earned milestone (docs/gamification.md §4). Earned once per user and
// never taken away, even when the sessions that earned it are deleted. The
// list of milestones lives in services/milestones/definitions.js.
const MilestoneSchema = new mongoose.Schema({
  userId:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  key:     { type: String, required: true },
  earnedAt: { type: Date, required: true },
  // The session whose end earned it; null when unlocked from past history.
  sessionId: { type: mongoose.Schema.Types.ObjectId, default: null },
  // Unlocked from history on the user's first check: the app doesn't announce it.
  fromHistory: { type: Boolean, default: false },
});

// Once per user, even when two session ends race (see saveEarned).
MilestoneSchema.index({ userId: 1, key: 1 }, { unique: true });

export default mongoose.model('Milestone', MilestoneSchema);
