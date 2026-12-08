import * as Schema from "effect/Schema";

export type OperandSource = "resource" | "subject" | "context" | "value";

export type ScalarConditionValue =
  | string
  | number
  | boolean
  | null
  | Date
  | undefined;

export interface ConditionRecord {
  readonly [key: string]: ConditionValue | readonly ConditionValue[];
}

export type ConditionValue =
  | ScalarConditionValue
  | readonly ConditionValue[]
  | ConditionRecord;

export const ConditionValueSchema: Schema.Codec<ConditionValue> =
  Schema.suspend(() =>
    Schema.Union([
      Schema.String,
      Schema.Number,
      Schema.Boolean,
      Schema.Null,
      Schema.Date,
      Schema.Undefined,
      Schema.Array(ConditionValueSchema),
      Schema.Record(
        Schema.String,
        Schema.Union([ConditionValueSchema, Schema.Array(ConditionValueSchema)])
      ),
    ])
  );

export const FactsSchema = Schema.Record(Schema.String, ConditionValueSchema);

export type Operand =
  | { readonly source: "resource"; readonly field: string }
  | { readonly source: "subject"; readonly field: string }
  | { readonly source: "context"; readonly field: string }
  | {
      readonly source: "value";
      readonly value: ConditionValue | readonly ConditionValue[];
    };

export type OperandFor<
  S extends OperandSource = OperandSource,
  F extends string = string,
> = S extends "value"
  ? {
      readonly source: S;
      readonly value: ConditionValue | readonly ConditionValue[];
    }
  : { readonly source: S; readonly field: F };

export type Condition =
  | {
      readonly op: "eq" | "neq" | "in";
      readonly left: Operand;
      readonly right: Operand;
    }
  | { readonly op: "and" | "or"; readonly conditions: readonly Condition[] }
  | { readonly op: "not"; readonly condition: Condition };

export type ConditionInput = Condition | ConditionBuilder;

export interface ConditionBuilder {
  readonly condition: Condition;
  and: (...conditions: readonly ConditionInput[]) => ConditionBuilder;
  or: (...conditions: readonly ConditionInput[]) => ConditionBuilder;
  not: () => ConditionBuilder;
}

export interface OperandBuilder<
  S extends OperandSource = OperandSource,
  F extends string = string,
> {
  readonly operand: OperandFor<S, F>;
  eq: (value: ConditionValue | OperandBuilder) => ConditionBuilder;
  neq: (value: ConditionValue | OperandBuilder) => ConditionBuilder;
  in: (values: readonly ConditionValue[]) => ConditionBuilder;
}

export const toCondition = (input: ConditionInput): Condition =>
  "op" in input ? input : input.condition;

export const isConditionRecord = (
  value: ConditionValue | readonly ConditionValue[] | OperandBuilder
): value is Readonly<
  Record<string, ConditionValue | readonly ConditionValue[]>
> =>
  value instanceof Object && !(value instanceof Date) && !Array.isArray(value);

const isValueList = (
  value: ConditionValue | readonly ConditionValue[]
): value is readonly ConditionValue[] => Array.isArray(value);

const isOperand = (
  value: ConditionValue | readonly ConditionValue[] | OperandBuilder
): value is Operand => {
  if (!isConditionRecord(value) || !("source" in value)) {
    return false;
  }

  const { source } = value;

  return (
    source === "resource" ||
    source === "subject" ||
    source === "context" ||
    source === "value"
  );
};

const isOperandBuilder = (
  value: ConditionValue | readonly ConditionValue[] | OperandBuilder
): value is OperandBuilder => {
  if (!isConditionRecord(value) || !("operand" in value)) {
    return false;
  }

  const { operand } = value;

  return isOperand(operand);
};

const toOperand = (
  value: ConditionValue | readonly ConditionValue[] | OperandBuilder
): Operand => {
  if (isOperandBuilder(value)) {
    return value.operand;
  }

  if (isOperand(value)) {
    return value;
  }

  return { source: "value", value };
};

const makeConditionBuilder = (condition: Condition): ConditionBuilder => ({
  and: (...conditions) =>
    makeConditionBuilder({
      conditions: [condition, ...conditions.map(toCondition)],
      op: "and",
    }),
  condition,
  not: () => makeConditionBuilder({ condition, op: "not" }),
  or: (...conditions) =>
    makeConditionBuilder({
      conditions: [condition, ...conditions.map(toCondition)],
      op: "or",
    }),
});

const makeOperandBuilder = <S extends OperandSource, F extends string>(
  operand: OperandFor<S, F>
): OperandBuilder<S, F> => ({
  eq: (value) =>
    makeConditionBuilder({
      left: operand,
      op: "eq",
      right: toOperand(value),
    }),
  in: (values) =>
    makeConditionBuilder({
      left: operand,
      op: "in",
      right: { source: "value", value: values },
    }),
  neq: (value) =>
    makeConditionBuilder({
      left: operand,
      op: "neq",
      right: toOperand(value),
    }),
  operand,
});

export const resource = <F extends string>(
  field: F
): OperandBuilder<"resource", F> =>
  makeOperandBuilder({ field, source: "resource" });

export const subject = <F extends string>(
  field: F
): OperandBuilder<"subject", F> =>
  makeOperandBuilder({ field, source: "subject" });

export const context = <F extends string>(
  field: F
): OperandBuilder<"context", F> =>
  makeOperandBuilder({ field, source: "context" });

export const and = (
  ...conditions: readonly ConditionInput[]
): ConditionBuilder =>
  makeConditionBuilder({ conditions: conditions.map(toCondition), op: "and" });

export const or = (
  ...conditions: readonly ConditionInput[]
): ConditionBuilder =>
  makeConditionBuilder({ conditions: conditions.map(toCondition), op: "or" });

export const not = (condition: ConditionInput): ConditionBuilder =>
  makeConditionBuilder({ condition: toCondition(condition), op: "not" });

const valuesEqual = (
  left: ConditionValue | readonly ConditionValue[],
  right: ConditionValue | readonly ConditionValue[]
): boolean => {
  if (Object.is(left, right)) {
    return true;
  }

  if (left instanceof Date && right instanceof Date) {
    return left.getTime() === right.getTime();
  }

  if (isValueList(left) && isValueList(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => valuesEqual(item, right[index]))
    );
  }

  if (isConditionRecord(left) && isConditionRecord(right)) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  return false;
};

export interface ConditionValues {
  readonly resource: Readonly<Record<string, ConditionValue>>;
  readonly subject: Readonly<Record<string, ConditionValue>>;
  readonly context: ConditionValue;
}

const resolveOperand = (
  operand: Operand,
  values: ConditionValues
): ConditionValue | readonly ConditionValue[] => {
  if (operand.source === "value") {
    return operand.value;
  }

  if (operand.source === "resource") {
    return values.resource[operand.field];
  }

  if (operand.source === "subject") {
    return values.subject[operand.field];
  }

  if (isConditionRecord(values.context)) {
    return values.context[operand.field];
  }

  return undefined;
};

export const evaluateCondition = (
  condition: Condition,
  values: ConditionValues
): boolean => {
  switch (condition.op) {
    case "and": {
      return condition.conditions.every((item) =>
        evaluateCondition(item, values)
      );
    }

    case "or": {
      return condition.conditions.some((item) =>
        evaluateCondition(item, values)
      );
    }

    case "not": {
      return !evaluateCondition(condition.condition, values);
    }

    case "eq":
    case "neq": {
      const left = resolveOperand(condition.left, values);
      const right = resolveOperand(condition.right, values);

      if (left === undefined || right === undefined) {
        return false;
      }

      return condition.op === "eq"
        ? valuesEqual(left, right)
        : !valuesEqual(left, right);
    }

    case "in": {
      const left = resolveOperand(condition.left, values);
      const right = resolveOperand(condition.right, values);

      if (left === undefined || !isValueList(right)) {
        return false;
      }

      return right.some((item) => valuesEqual(left, item));
    }

    default: {
      return false;
    }
  }
};
