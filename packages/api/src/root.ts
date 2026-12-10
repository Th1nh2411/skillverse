import { publicProcedure, router } from "./trpc";
import { discoverRouter } from "./routers/discover";
import { onboardingRouter } from "./routers/onboarding";
import { profileRouter } from "./routers/profile";
import { levelUpRouter, proofRouter, shareRouter } from "./routers/proof";
import { reviewRouter } from "./routers/review";
import { adminRouter } from "./routers/admin";
import { proposalRouter } from "./routers/proposal";
import {
  challengeRouter,
  duelRouter,
  homeRouter,
  messageRouter,
  notificationRouter,
  postRouter,
  reportRouter,
  socialRouter,
  swapRouter,
} from "./routers/social";
import { skillRouter } from "./routers/skill";
import { milestoneRouter, saveRouter } from "./routers/personal";
import { analyticsRouter, feedRouter, userRouter } from "./routers/growth";
import { tipRouter } from "./routers/tip";
import { communityRouter } from "./routers/community";
import { pushRouter } from "./routers/push";
import { characterRouter, companionRouter } from "./routers/gameLayer";
import { practiceRouter, recapRouter, rhythmRouter } from "./routers/retention";
import { appInfoRouter, phoneRouter, squadRouter } from "./routers/scale";

export const appRouter = router({
  health: publicProcedure.query(() => ({ ok: true as const })),
  /** Người dùng hiện tại (null nếu chưa đăng nhập), gồm `ageBand` (D78). Không trả email. */
  me: publicProcedure.query(({ ctx }) => ctx.user),
  skill: skillRouter,
  discover: discoverRouter,
  profile: profileRouter,
  onboarding: onboardingRouter,
  proof: proofRouter,
  review: reviewRouter,
  levelUp: levelUpRouter,
  share: shareRouter,
  home: homeRouter,
  post: postRouter,
  challenge: challengeRouter,
  duel: duelRouter,
  social: socialRouter,
  swap: swapRouter,
  message: messageRouter,
  notification: notificationRouter,
  report: reportRouter,
  proposal: proposalRouter,
  admin: adminRouter,
  milestone: milestoneRouter,
  save: saveRouter,
  analytics: analyticsRouter,
  user: userRouter,
  feed: feedRouter,
  tip: tipRouter,
  community: communityRouter,
  push: pushRouter,
  companion: companionRouter,
  character: characterRouter,
  rhythm: rhythmRouter,
  practice: practiceRouter,
  recap: recapRouter,
  /** Giai đoạn 4 (sau cờ tính năng): cờ cho UI, tổ đội, xác thực số điện thoại. */
  app: appInfoRouter,
  squad: squadRouter,
  phone: phoneRouter,
});

export type AppRouter = typeof appRouter;
