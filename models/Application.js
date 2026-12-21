const mongoose = require('mongoose');

const STATUSES = ['Wishlist', 'Applied', 'Interview', 'Offer', 'Rejected'];

const applicationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    company: { type: String, required: true, trim: true, maxlength: 100 },
    role: { type: String, required: true, trim: true, maxlength: 100 },
    status: { type: String, enum: STATUSES, default: 'Applied' },
    location: { type: String, trim: true, maxlength: 100 },
    source: { type: String, trim: true, maxlength: 60 },   // LinkedIn, referral, careers page...
    salary: { type: String, trim: true, maxlength: 60 },
    jobUrl: { type: String, trim: true, maxlength: 500 },
    appliedDate: { type: Date, default: Date.now },
    followUpDate: { type: Date },
    notes: { type: String, trim: true, maxlength: 2000 },
    // Every status change is recorded, which powers the history list
    timeline: [
      {
        status: { type: String, enum: STATUSES },
        date: { type: Date, default: Date.now },
        _id: false
      }
    ]
  },
  { timestamps: true }
);

applicationSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Application', applicationSchema);
