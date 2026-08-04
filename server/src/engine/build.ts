import {
  partnershipOfSeat,
  type Card,
  type GameState,
  type House,
  type PlayBuild,
} from "@seep/shared";
import {
  cardValue,
  cardsEqual,
  findAllSummingSubsets,
  findCardIndex,
  partitionIntoGroups,
  removeCardAt,
} from "./utils";

const MIN_HOUSE_VALUE = 9;
const MAX_HOUSE_VALUE = 13;

function seatOfPlayer(state: GameState, playerId: string): number {
  return state.seats.findIndex((s) => s.playerId === playerId);
}

function sameTeam(
  state: GameState,
  playerIdA: string,
  playerIdB: string,
): boolean {
  const seatA = seatOfPlayer(state, playerIdA);
  const seatB = seatOfPlayer(state, playerIdB);
  return (
    partnershipOfSeat(seatA, state.playerCount) ===
    partnershipOfSeat(seatB, state.playerCount)
  );
}

/**
 * Ownership when adding matching value to an existing house (cementing).
 * If the actor already owns it, they're just topping up their own
 * obligation. If their partner already owns it, the partner keeps sole
 * responsibility and the actor adds freely. Otherwise (only opponents own
 * it, or it has no owner yet) the actor must retain a spare matching card
 * and becomes an additional owner.
 */
function resolveCementOwnership(
  state: GameState,
  actorPlayerId: string,
  currentOwners: string[],
): { owners: string[]; mustRetainCard: boolean } {
  if (currentOwners.includes(actorPlayerId)) {
    return { owners: currentOwners, mustRetainCard: true };
  }
  const partnerAlreadyOwns = currentOwners.some((ownerId) =>
    sameTeam(state, actorPlayerId, ownerId),
  );
  if (partnerAlreadyOwns) {
    return { owners: currentOwners, mustRetainCard: false };
  }
  return { owners: [...currentOwners, actorPlayerId], mustRetainCard: true };
}

/**
 * Establishes a new house, or adds to / breaks / cements an existing one
 * (`action.targetHouseId`).
 *
 * Cementing adds a second independent "copy" of the house's value: the
 * played card plus any selected loose floor cards must sum to *exactly*
 * the house's current, unchanged value (never your own house? no — it's
 * legal on your own house too, it just may cost you a spare card). Owners
 * only ever change on cementing when the actor isn't already covered by
 * themselves or their partner.
 *
 * Breaking *raises* an ordinary house's value by adding one card from
 * hand — never floor cards, per the real rule — so the new value is the
 * house's old value plus that card's own capture value. It's illegal on
 * your own house, and it seizes sole ownership for the breaker. A cemented
 * house can never be broken, only added to.
 */
export function applyBuild(
  state: GameState,
  seat: number,
  action: PlayBuild,
): GameState | { error: string } {
  const seatState = state.seats[seat];
  const cardIndex = findCardIndex(seatState.hand, action.card);
  if (cardIndex === -1) {
    return { error: "Played card is not in your hand" };
  }

  const looseIndexes: number[] = [];
  for (const floorCard of action.floorCards) {
    const idx = state.floor.findIndex(
      (f, i) =>
        f.type === "card" &&
        cardsEqual(f.card, floorCard) &&
        !looseIndexes.includes(i),
    );
    if (idx === -1) {
      return {
        error: `Card ${floorCard.rank} of ${floorCard.suit} is not a loose card available to build with`,
      };
    }
    looseIndexes.push(idx);
  }

  const addedValue =
    cardValue(action.card) +
    action.floorCards.reduce((sum, c) => sum + cardValue(c), 0);

  let targetHouse: House | null = null;
  if (action.targetHouseId) {
    const item = state.floor.find(
      (f) => f.type === "house" && f.house.id === action.targetHouseId,
    );
    if (!item || item.type !== "house") {
      return { error: `House ${action.targetHouseId} is not on the floor` };
    }
    targetHouse = item.house;
  }

  let resultValue: number;
  let resultCards: Card[];
  let resultOwners: string[];
  let mustRetainCard: boolean;
  let cemented: boolean;
  const removedHouseIds = new Set<string>();

  if (!targetHouse) {
    if (action.floorCards.length === 0) {
      return {
        error: "Building a new house requires at least one floor card",
      };
    }
    if (
      action.declaredValue < MIN_HOUSE_VALUE ||
      action.declaredValue > MAX_HOUSE_VALUE
    ) {
      return {
        error: `A house must be valued ${MIN_HOUSE_VALUE}-${MAX_HOUSE_VALUE}`,
      };
    }
    // The played card and selected floor cards don't have to sum to the
    // declared value as one pile — playing a card onto a floor card (or
    // set of cards) of the *same* value combines them as separate copies
    // instead (e.g. a jack onto a loose jack makes an 11-house, not a
    // 22-house), same as cementing an existing house. Any full partition
    // into groups that each sum to the declared value is legal; more than
    // one group means it's cemented from the moment it's created.
    const newHouseCards = [action.card, ...action.floorCards];
    if (!partitionIntoGroups(newHouseCards, action.declaredValue)) {
      return {
        error: `Played card and selected floor cards don't split into groups that each add up to ${action.declaredValue}`,
      };
    }
    resultValue = action.declaredValue;
    resultCards = newHouseCards;
    resultOwners = [seatState.playerId];
    mustRetainCard = true;
    cemented = addedValue / action.declaredValue > 1;
  } else if (!targetHouse.cemented) {
    const isBreakAttempt = action.declaredValue > targetHouse.value;
    if (isBreakAttempt) {
      if (action.floorCards.length > 0) {
        return {
          error:
            "Breaking a house can only use a single card from your hand, never floor cards",
        };
      }
      const brokenValue = targetHouse.value + cardValue(action.card);
      if (action.declaredValue !== brokenValue) {
        return {
          error: `Declared value ${action.declaredValue} does not match the broken total ${brokenValue}`,
        };
      }
      if (brokenValue > MAX_HOUSE_VALUE) {
        return {
          error: `A house must be valued ${MIN_HOUSE_VALUE}-${MAX_HOUSE_VALUE}`,
        };
      }
      if (targetHouse.owners.includes(seatState.playerId)) {
        return { error: "You cannot break your own house" };
      }
      removedHouseIds.add(targetHouse.id);
      resultValue = brokenValue;
      resultCards = [...targetHouse.cards, action.card];
      resultOwners = [seatState.playerId];
      mustRetainCard = true;
      cemented = false;
    } else {
      if (action.declaredValue !== targetHouse.value) {
        return {
          error: `Declared value ${action.declaredValue} does not match the house's value ${targetHouse.value}`,
        };
      }
      if (addedValue !== targetHouse.value) {
        return {
          error: `Cementing requires the played card and any selected floor cards to add up to exactly ${targetHouse.value}`,
        };
      }
      removedHouseIds.add(targetHouse.id);
      const resolved = resolveCementOwnership(
        state,
        seatState.playerId,
        targetHouse.owners,
      );
      resultValue = targetHouse.value;
      resultCards = [...targetHouse.cards, action.card, ...action.floorCards];
      resultOwners = resolved.owners;
      mustRetainCard = resolved.mustRetainCard;
      cemented = true;
    }
  } else {
    if (action.declaredValue !== targetHouse.value) {
      return { error: "A cemented house can only be added to, never broken" };
    }
    if (addedValue !== targetHouse.value) {
      return {
        error: `Adding to a cemented house requires the played card and any selected floor cards to add up to exactly ${targetHouse.value}`,
      };
    }
    removedHouseIds.add(targetHouse.id);
    const resolved = resolveCementOwnership(
      state,
      seatState.playerId,
      targetHouse.owners,
    );
    resultValue = targetHouse.value;
    resultCards = [...targetHouse.cards, action.card, ...action.floorCards];
    resultOwners = resolved.owners;
    mustRetainCard = resolved.mustRetainCard;
    cemented = true;
  }

  const handAfterPlay = removeCardAt(seatState.hand, cardIndex);
  if (
    mustRetainCard &&
    !handAfterPlay.some((c) => cardValue(c) === resultValue)
  ) {
    return {
      error: `You must hold a card matching the house's value (${resultValue}) to do this`,
    };
  }

  // Invariant: no two separate houses of the same value. If our result
  // collides with another house, merge them into one cemented house.
  const collidingHouse = state.floor.find(
    (f) =>
      f.type === "house" &&
      f.house.value === resultValue &&
      !removedHouseIds.has(f.house.id),
  );
  if (collidingHouse && collidingHouse.type === "house") {
    resultCards = [...resultCards, ...collidingHouse.house.cards];
    resultOwners = Array.from(
      new Set([...resultOwners, ...collidingHouse.house.owners]),
    );
    removedHouseIds.add(collidingHouse.house.id);
    cemented = true;
  }

  // Invariant: no house coexists with loose cards that add up to its
  // value — fold in every such stray match, not just the first (an
  // unowned loose fold never introduces a new owner, since nobody was
  // responsible for those cards). Real Seep absorbs all disjoint matches
  // at once: e.g. establishing a queen-house folds in both a loose queen
  // AND an unrelated loose 8+4 in the same move.
  const remainingLooseCards = state.floor
    .map((f, i) => ({ f, i }))
    .filter(({ f, i }) => f.type === "card" && !looseIndexes.includes(i));
  const foldGroups = findAllSummingSubsets(
    remainingLooseCards.map(({ f }) => (f as { card: Card }).card),
    resultValue,
  );
  const foldedFloorIndexes = new Set<number>();
  for (const group of foldGroups) {
    for (const localIdx of group) {
      const { f, i } = remainingLooseCards[localIdx];
      if (f.type === "card") {
        resultCards = [...resultCards, f.card];
        foldedFloorIndexes.add(i);
      }
    }
  }
  if (foldGroups.length > 0) {
    cemented = true;
  }

  const house: House = {
    id: targetHouse ? targetHouse.id : `house-${state.nextHouseId}`,
    value: resultValue,
    cards: resultCards,
    cemented,
    owners: resultOwners,
  };

  const floor = [
    ...state.floor.filter((f, i) => {
      if (f.type === "house") return !removedHouseIds.has(f.house.id);
      return !looseIndexes.includes(i) && !foldedFloorIndexes.has(i);
    }),
    { type: "house" as const, house },
  ];

  const seats = state.seats.map((s, i) =>
    i === seat ? { ...s, hand: handAfterPlay } : s,
  );

  return {
    ...state,
    seats,
    floor,
    turn: (seat + 1) % state.playerCount,
    nextHouseId: targetHouse ? state.nextHouseId : state.nextHouseId + 1,
  };
}
