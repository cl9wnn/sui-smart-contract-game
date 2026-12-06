module obval::game;

// === Imports ===

use sui::{clock, coin::Coin, sui::SUI};

// === Errors ===

const EGameAlreadyStarted: u64 = 0;
const EAlreadyJoined: u64 = 1;
const EGameNotActive: u64 = 2;
const ENotYourTurn: u64 = 3;
const ETurnExpired: u64 = 4;
const EInvalidCell: u64 = 5;
const ECellNotAdjacent: u64 = 6;
const ECellUnavailable: u64 = 7;
const ETurnStillActive: u64 = 8;
const ENotWaitingPlayer: u64 = 9;
const EGameFinished: u64 = 10;
const ENotAPlayer: u64 = 11;
const EInvalidColor: u64 = 12;
const EColorAlreadyPurchased: u64 = 13;
const EIncorrectPayment: u64 = 14;

// === Constants ===

const BOARD_SIDE: u64 = 5;
const CELL_COUNT: u64 = 25;
const TURN_DURATION_MS: u64 = 60_000;
const SKIN_PRICE_MIST: u64 = 10_000_000;
const PALETTE_SIZE: u8 = 6;

// === Structs ===

/// Immutable payment settings shared by every game from this package
public struct Settings has key {
    id: UID,
    payment_recipient: address,
}

public struct Player has copy, drop, store {
    account: address,
    cell: u64,
    color: u8,
    purchased_color: bool,
}

public struct Game has key {
    id: UID,
    players: vector<Player>,
    collapsed_cells: vector<bool>,
    turn: u64,
    deadline_ms: u64,
    winner: Option<address>,
}

/// A snapshot for the web client. Cell indices are row-major (0 through 24)
public struct GameView has copy, drop {
    players: vector<Player>,
    collapsed_cells: vector<bool>,
    current_player: Option<address>,
    deadline_ms: Option<u64>,
    winner: Option<address>,
    skin_price_mist: u64,
}

fun init(ctx: &mut TxContext) {
    transfer::freeze_object(Settings {
        id: object::new(ctx),
        payment_recipient: ctx.sender(),
    });
}

// === Game actions ===

public fun create_game(ctx: &mut TxContext) {
    let mut collapsed_cells = vector[];
    while (collapsed_cells.length() < CELL_COUNT) {
        collapsed_cells.push_back(false);
    };

    transfer::share_object(Game {
        id: object::new(ctx),
        players: vector[new_player(ctx.sender(), 0, 0)],
        collapsed_cells,
        turn: 0,
        deadline_ms: 0,
        winner: option::none(),
    });
}

public fun join_game(game: &mut Game, ctx: &mut TxContext) {
    assert!(game.players.length() == 1, EGameAlreadyStarted);
    assert!(game.players[0].account != ctx.sender(), EAlreadyJoined);

    game.players.push_back(new_player(ctx.sender(), CELL_COUNT - 1, 1));
    game.deadline_ms = clock::borrow().timestamp_ms() + TURN_DURATION_MS;
}

/// Coordinates are zero-based. Only a successful move starts the next turn
public fun play_turn(game: &mut Game, row: u8, column: u8, ctx: &mut TxContext) {
    assert!(is_active(game), EGameNotActive);

    let turn = game.turn;
    let opponent = 1 - turn;
    assert!(game.players[turn].account == ctx.sender(), ENotYourTurn);

    let now = clock::borrow().timestamp_ms();
    assert!(now < game.deadline_ms, ETurnExpired);
    assert!((row as u64) < BOARD_SIDE && (column as u64) < BOARD_SIDE, EInvalidCell);

    let from = game.players[turn].cell;
    let to = (row as u64) * BOARD_SIDE + (column as u64);
    let opponent_cell = game.players[opponent].cell;
    assert!(neighbors(from).contains(&to), ECellNotAdjacent);
    assert!(is_open(game, to, opponent_cell), ECellUnavailable);

    *game.collapsed_cells.borrow_mut(from) = true;
    game.players.borrow_mut(turn).cell = to;

    if (has_legal_move(game, opponent_cell, to)) {
        game.turn = opponent;
        game.deadline_ms = now + TURN_DURATION_MS;
    } else {
        game.winner = option::some(ctx.sender());
    };
}

public fun claim_timeout(game: &mut Game, ctx: &mut TxContext) {
    assert!(is_active(game), EGameNotActive);
    assert!(ctx.sender() == game.players[1 - game.turn].account, ENotWaitingPlayer);
    assert!(clock::borrow().timestamp_ms() >= game.deadline_ms, ETurnStillActive);
    game.winner = option::some(ctx.sender());
}

/// The caller pays exactly the price shown in the game snapshot
public fun buy_skin(
    game: &mut Game,
    settings: &Settings,
    color: u8,
    payment: Coin<SUI>,
    ctx: &mut TxContext,
) {
    assert!(game.winner.is_none(), EGameFinished);

    let player = if (game.players[0].account == ctx.sender()) {
        &mut game.players[0]
    } else {
        assert!(
            game.players.length() == 2 && game.players[1].account == ctx.sender(),
            ENotAPlayer,
        );
        &mut game.players[1]
    };

    assert!(!player.purchased_color, EColorAlreadyPurchased);
    assert!(color < PALETTE_SIZE && color != player.color, EInvalidColor);
    assert!(payment.value() == SKIN_PRICE_MIST, EIncorrectPayment);

    player.color = color;
    player.purchased_color = true;
    transfer::public_transfer(payment, settings.payment_recipient);
}

// === Read-only access ===

public fun get_game(game: &Game): GameView {
    let active = is_active(game);
    GameView {
        players: game.players,
        collapsed_cells: game.collapsed_cells,
        current_player: if (active) option::some(game.players[game.turn].account) else option::none(),
        deadline_ms: if (active) option::some(game.deadline_ms) else option::none(),
        winner: game.winner,
        skin_price_mist: SKIN_PRICE_MIST,
    }
}

// === Private helpers ===

fun new_player(account: address, cell: u64, color: u8): Player {
    Player { account, cell, color, purchased_color: false }
}

fun is_active(game: &Game): bool {
    game.players.length() == 2 && game.winner.is_none()
}

fun neighbors(cell: u64): vector<u64> {
    let row = cell / BOARD_SIDE;
    let column = cell % BOARD_SIDE;
    let mut cells = vector[];
    if (row > 0) cells.push_back(cell - BOARD_SIDE);
    if (row + 1 < BOARD_SIDE) cells.push_back(cell + BOARD_SIDE);
    if (column > 0) cells.push_back(cell - 1);
    if (column + 1 < BOARD_SIDE) cells.push_back(cell + 1);
    cells
}

fun is_open(game: &Game, cell: u64, occupied: u64): bool {
    cell != occupied && !game.collapsed_cells[cell]
}

fun has_legal_move(game: &Game, from: u64, occupied: u64): bool {
    neighbors(from).any!(|cell| is_open(game, *cell, occupied))
}

// === Test helpers ===

#[test_only]
public(package) fun init_for_testing(ctx: &mut TxContext) {
    init(ctx);
}

#[test_only]
public(package) fun view_fields_for_testing(
    view: GameView,
): (vector<Player>, vector<bool>, Option<address>, Option<u64>, Option<address>) {
    let GameView { players, collapsed_cells, current_player, deadline_ms, winner, skin_price_mist: _ } =
        view;
    (players, collapsed_cells, current_player, deadline_ms, winner)
}

#[test_only]
public(package) fun player_fields_for_testing(player: &Player): (u64, u8, bool) {
    (player.cell, player.color, player.purchased_color)
}
