import mongoose from 'mongoose';

const userConsentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  consentGiven: {
    type: Boolean,
    required: true,
    default: false
  },
  consentTimestamp: {
    type: Date,
    required: true,
    default: Date.now
  },
  policyVersion: {
    type: String,
    required: true
  },
  ipAddress: {
    type: String
  },
  userAgent: {
    type: String
  },
  dataProcessingConsent: {
    type: Boolean,
    default: false
  },
  marketingConsent: {
    type: Boolean,
    default: false
  },
  thirdPartyConsent: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

userConsentSchema.index({ userId: 1 });
userConsentSchema.index({ consentTimestamp: 1 });

const UserConsent = mongoose.model('UserConsent', userConsentSchema);

export default UserConsent;
