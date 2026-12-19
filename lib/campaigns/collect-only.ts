/**
 * Collect-only campaigns record who replied to a story and what they said,
 * and send nothing: no DM, email prompt, follow prompt, follow-up or public
 * reply. These helpers keep the API's create and update paths in agreement on
 * what that means.
 */

/**
 * Every messaging option a collect-only campaign forces off. Spread over the
 * campaign data on create, and over the update on PATCH, so nothing that could
 * send survives.
 */
export const COLLECT_ONLY_MESSAGING_OFF = {
  dmMessage: "",
  dmTriggerEnabled: false,
  openingDmEnabled: false,
  openingDmMessage: null,
  openingDmButtonLabel: null,
  requireFollow: false,
  followPromptMessage: null,
  followPromptButtonLabel: null,
  followUpEnabled: false,
  followUpMessage: null,
  followUpDelayMinutes: 0,
  collectEmail: false,
  emailPromptMessage: null,
  emailDelivery: "DM",
  emailSubject: null,
  publicReplyEnabled: false,
  publicReplyMessage: null,
  publicReplyMessages: [] as string[],
} as const;

/** The fields that decide whether a campaign, as it will be saved, is valid. */
export interface CampaignShape {
  collectOnly: boolean;
  storyIds: string[];
  postId: string | null;
  matchAnyPost: boolean;
  pendingNextReel: boolean;
  dmMessage: string;
}

export const COLLECT_ONLY_STORY_ERROR =
  "Collect-only works on story campaigns only. Choose one or more stories.";
export const DM_MESSAGE_REQUIRED_ERROR =
  "Add the DM message. Only collect-only story campaigns can run without one.";

/**
 * Check the campaign as it will be saved (after a PATCH is merged onto the
 * existing row). Returns the problem as { field, message }, or null if valid.
 */
export function validateCampaignShape(
  campaign: CampaignShape
): { field: "collectOnly" | "dmMessage"; message: string } | null {
  if (campaign.collectOnly) {
    const targetsPosts =
      Boolean(campaign.postId) || campaign.matchAnyPost || campaign.pendingNextReel;
    if (campaign.storyIds.length === 0 || targetsPosts) {
      return { field: "collectOnly", message: COLLECT_ONLY_STORY_ERROR };
    }
    return null;
  }

  if (!campaign.dmMessage.trim()) {
    return { field: "dmMessage", message: DM_MESSAGE_REQUIRED_ERROR };
  }
  return null;
}
