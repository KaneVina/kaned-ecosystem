import { CONSENT_VERSION, type CurrentUserDto } from '@kaned/shared';

/** Whether the account still has onboarding to go through: no consent to the current notes, or welcome not seen. */
export function needsOnboarding(user: Pick<CurrentUserDto, 'consentVersion' | 'welcomeSeenAt'>): boolean {
  return user.consentVersion !== CONSENT_VERSION || !user.welcomeSeenAt;
}

/** The first step the account may be on: 2 until the current notes are accepted (step 1 is only a greeting), then 3. */
export function onboardingStepFor(user: Pick<CurrentUserDto, 'consentVersion' | 'welcomeSeenAt'>): 1 | 2 | 3 {
  if (user.consentVersion === CONSENT_VERSION) return 3;
  return 1;
}
