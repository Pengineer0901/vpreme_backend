import crypto from 'crypto';
import SystemLog from '../models/SystemLog.js';
import UserConsent from '../models/UserConsent.js';
import User from '../models/User.js';

const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32);
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

export const encryptField = (text) => {
  if (!text) return null;

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, ENCRYPTION_KEY, iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString('hex'),
    encryptedData: encrypted,
    authTag: authTag.toString('hex')
  };
};

export const decryptField = (encryptedObj) => {
  if (!encryptedObj || !encryptedObj.encryptedData) return null;

  try {
    const decipher = crypto.createDecipheriv(
      ENCRYPTION_ALGORITHM,
      ENCRYPTION_KEY,
      Buffer.from(encryptedObj.iv, 'hex')
    );

    decipher.setAuthTag(Buffer.from(encryptedObj.authTag, 'hex'));

    let decrypted = decipher.update(encryptedObj.encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    console.error('Decryption error:', error);
    return null;
  }
};

export const logAction = async (userId, action, category, metadata = {}, severity = 'info') => {
  try {
    const anonymizedMetadata = { ...metadata };
    delete anonymizedMetadata.password;
    delete anonymizedMetadata.token;
    delete anonymizedMetadata.apiKey;
    delete anonymizedMetadata.promptContent;

    await SystemLog.create({
      userId: userId || 'anonymous',
      action,
      category,
      severity,
      metadata: anonymizedMetadata,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
      errorMessage: metadata.error?.message,
      stackTrace: process.env.NODE_ENV === 'development' ? metadata.error?.stack : undefined
    });
  } catch (error) {
    console.error('Logging error:', error);
  }
};

export const anonymizeLogs = async () => {
  try {
    const daysToAnonymize = parseInt(process.env.ANONYMIZE_LOGS_AFTER_DAYS || '30');
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysToAnonymize);

    await SystemLog.updateMany(
      {
        createdAt: { $lt: cutoffDate },
        anonymized: false
      },
      {
        $set: {
          userId: 'anonymized',
          ipAddress: null,
          userAgent: null,
          metadata: {},
          anonymized: true,
          anonymizedAt: new Date()
        }
      }
    );

    console.log(`Anonymized logs older than ${daysToAnonymize} days`);
  } catch (error) {
    console.error('Anonymization error:', error);
  }
};

export const deleteOldLogs = async () => {
  try {
    const retentionDays = parseInt(process.env.LOG_RETENTION_DAYS || '90');
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const result = await SystemLog.deleteMany({
      createdAt: { $lt: cutoffDate }
    });

    console.log(`Deleted ${result.deletedCount} logs older than ${retentionDays} days`);
  } catch (error) {
    console.error('Log deletion error:', error);
  }
};

export const recordConsent = async (userId, consentData, ipAddress, userAgent) => {
  try {
    const policyVersion = process.env.PRIVACY_POLICY_VERSION || '1.0';

    const consent = await UserConsent.findOneAndUpdate(
      { userId },
      {
        consentGiven: true,
        consentTimestamp: new Date(),
        policyVersion,
        ipAddress,
        userAgent,
        dataProcessingConsent: consentData.dataProcessing || false,
        marketingConsent: consentData.marketing || false,
        thirdPartyConsent: consentData.thirdParty || false
      },
      { upsert: true, new: true }
    );

    await logAction(userId, 'consent_recorded', 'system', {
      policyVersion,
      ipAddress,
      userAgent
    });

    return consent;
  } catch (error) {
    console.error('Consent recording error:', error);
    throw error;
  }
};

export const getUserConsent = async (userId) => {
  try {
    return await UserConsent.findOne({ userId });
  } catch (error) {
    console.error('Get consent error:', error);
    return null;
  }
};

export const exportUserData = async (userId) => {
  try {
    const user = await User.findById(userId).select('-password');
    const consent = await UserConsent.findOne({ userId });
    const logs = await SystemLog.find({ userId, anonymized: false })
      .select('-stackTrace')
      .limit(1000)
      .sort({ createdAt: -1 });

    await logAction(userId, 'data_export', 'system', { recordCount: logs.length });

    return {
      user,
      consent,
      logs,
      exportDate: new Date(),
      policyVersion: process.env.PRIVACY_POLICY_VERSION || '1.0',
      hostingRegion: process.env.HOSTING_REGION || 'US'
    };
  } catch (error) {
    console.error('Export user data error:', error);
    throw error;
  }
};

export const deleteUserData = async (userId) => {
  try {
    await User.findByIdAndDelete(userId);
    await UserConsent.deleteOne({ userId });
    await SystemLog.deleteMany({ userId });

    await logAction('system', 'user_data_deleted', 'system', {
      deletedUserId: userId,
      timestamp: new Date()
    });

    return { success: true, message: 'All user data deleted' };
  } catch (error) {
    console.error('Delete user data error:', error);
    throw error;
  }
};

export const checkConsentRequired = async (userId) => {
  const consent = await getUserConsent(userId);
  const currentVersion = process.env.PRIVACY_POLICY_VERSION || '1.0';

  if (!consent || consent.policyVersion !== currentVersion) {
    return true;
  }

  return false;
};
