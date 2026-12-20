import { CfnBudget } from "aws-cdk-lib/aws-budgets";
import { CfnParameter } from "aws-cdk-lib/core";
import type { Construct } from "constructs";
import { stackConfig } from "../config/stack";

/** アカウント全体の月間実績を監視する。金額と通知先はデプロイ時に指定する。 */
export function createBudget(scope: Construct) {
  const b = stackConfig.budget;
  const email = new CfnParameter(scope, b.emailId, {
    type: "String",
    allowedPattern: "[^@ ]+@[^@ ]+[.][^@ ]+",
    noEcho: true,
  });
  const amount = new CfnParameter(scope, b.amountId, { type: "Number", minValue: 1 });
  new CfnBudget(scope, b.id, {
    budget: {
      budgetName: b.name,
      budgetType: "COST",
      timeUnit: "MONTHLY",
      budgetLimit: { amount: amount.valueAsNumber, unit: "USD" },
    },
    notificationsWithSubscribers: [
      {
        notification: {
          comparisonOperator: "GREATER_THAN",
          notificationType: "ACTUAL",
          thresholdType: "PERCENTAGE",
          threshold: b.threshold,
        },
        subscribers: [{ subscriptionType: "EMAIL", address: email.valueAsString }],
      },
    ],
  });
}
