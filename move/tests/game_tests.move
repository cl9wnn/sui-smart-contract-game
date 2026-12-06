#[test_only]
module obval::game_tests;

use obval::game::{Self, Game, Settings};
use sui::{clock, coin::Coin, sui::SUI, test_scenario::{Self, Scenario}};

const TURN_DURATION_MS: u64 = 60_000;
const SKIN_PRICE_MIST: u64 = 10_000_000;

const PUBLISHER: address = @0xcafe;
const PLAYER_ONE: address = @0xa;
const PLAYER_TWO: address = @0xb;

fun started_game(): Scenario {
    let mut scenario = test_scenario::begin(PUBLISHER);
    game::init_for_testing(scenario.ctx());

    scenario.next_tx(PLAYER_ONE);
    game::create_game(scenario.ctx());

    scenario.next_tx(PLAYER_TWO);
    let mut game = scenario.take_shared<Game>();
    game::join_game(&mut game, scenario.ctx());
    test_scenario::return_shared(game);
    scenario
}

fun move_robot(scenario: &mut Scenario, player: address, row: u8, column: u8) {
    scenario.next_tx(player);
    let mut game = scenario.take_shared<Game>();
    game::play_turn(&mut game, row, column, scenario.ctx());
    test_scenario::return_shared(game);
}

fun start_timed_turn(scenario: &mut Scenario, sender: address, before_deadline_ms: u64) {
    scenario.next_tx(sender);
    let game = scenario.take_shared<Game>();
    let (_, _, _, deadline_ms, _) = game::view_fields_for_testing(game::get_game(&game));
    let timestamp = deadline_ms.destroy_some() - before_deadline_ms;
    test_scenario::return_shared(game);
    let context = scenario.ctx_builder().set_clock_timestamp(timestamp);
    scenario.next_with_context(context);
}

#[test]
fun creator_moves_first_and_departed_cell_collapses() {
    let mut scenario = started_game();
    scenario.next_tx(PLAYER_ONE);

    let mut game = scenario.take_shared<Game>();
    let (players, collapsed_cells, current_player, _, _) =
        game::view_fields_for_testing(game::get_game(&game));
    assert!(players.length() == 2);
    let (first_cell, _, _) = game::player_fields_for_testing(&players[0]);
    let (second_cell, _, _) = game::player_fields_for_testing(&players[1]);
    assert!(first_cell == 0 && second_cell == 24);
    assert!(current_player == option::some(PLAYER_ONE));
    assert!(collapsed_cells == vector[
        false, false, false, false, false,
        false, false, false, false, false,
        false, false, false, false, false,
        false, false, false, false, false,
        false, false, false, false, false,
    ]);

    game::play_turn(&mut game, 0, 1, scenario.ctx());
    let (players, collapsed_cells, current_player, deadline_ms, _) =
        game::view_fields_for_testing(game::get_game(&game));
    let (first_cell, _, _) = game::player_fields_for_testing(&players[0]);
    assert!(first_cell == 1);
    assert!(collapsed_cells[0] && !collapsed_cells[1]);
    assert!(current_player == option::some(PLAYER_TWO));
    assert!(deadline_ms == option::some(clock::borrow().timestamp_ms() + TURN_DURATION_MS));

    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::EAlreadyJoined)]
fun creator_cannot_join_as_second_player() {
    let mut scenario = test_scenario::begin(PLAYER_ONE);
    game::create_game(scenario.ctx());

    scenario.next_tx(PLAYER_ONE);
    let mut game = scenario.take_shared<Game>();
    game::join_game(&mut game, scenario.ctx());
    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ENotYourTurn)]
fun second_player_cannot_move_first() {
    let mut scenario = started_game();
    move_robot(&mut scenario, PLAYER_TWO, 4, 3);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ECellNotAdjacent)]
fun diagonal_move_is_rejected() {
    let mut scenario = started_game();
    move_robot(&mut scenario, PLAYER_ONE, 1, 1);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ECellUnavailable)]
fun robot_cannot_return_to_a_collapsed_cell() {
    let mut scenario = started_game();
    move_robot(&mut scenario, PLAYER_ONE, 0, 1);
    move_robot(&mut scenario, PLAYER_TWO, 4, 3);
    move_robot(&mut scenario, PLAYER_ONE, 0, 0);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ECellUnavailable)]
fun robot_cannot_move_onto_the_opponent() {
    let mut scenario = started_game();
    move_robot(&mut scenario, PLAYER_ONE, 0, 1);
    move_robot(&mut scenario, PLAYER_TWO, 4, 3);
    move_robot(&mut scenario, PLAYER_ONE, 1, 1);
    move_robot(&mut scenario, PLAYER_TWO, 4, 2);
    move_robot(&mut scenario, PLAYER_ONE, 2, 1);
    move_robot(&mut scenario, PLAYER_TWO, 3, 2);
    move_robot(&mut scenario, PLAYER_ONE, 2, 2);
    move_robot(&mut scenario, PLAYER_TWO, 2, 2);
    scenario.end();
}

#[test]
fun trapping_the_opponent_ends_the_game() {
    let mut scenario = started_game();
    move_robot(&mut scenario, PLAYER_ONE, 0, 1);
    move_robot(&mut scenario, PLAYER_TWO, 3, 4);
    move_robot(&mut scenario, PLAYER_ONE, 1, 1);
    move_robot(&mut scenario, PLAYER_TWO, 2, 4);
    move_robot(&mut scenario, PLAYER_ONE, 1, 2);
    move_robot(&mut scenario, PLAYER_TWO, 1, 4);
    move_robot(&mut scenario, PLAYER_ONE, 1, 3);
    move_robot(&mut scenario, PLAYER_TWO, 0, 4);
    move_robot(&mut scenario, PLAYER_ONE, 0, 3);

    scenario.next_tx(PLAYER_ONE);
    let game = scenario.take_shared<Game>();
    let (_, _, current_player, deadline_ms, winner) =
        game::view_fields_for_testing(game::get_game(&game));
    assert!(winner == option::some(PLAYER_ONE));
    assert!(current_player.is_none() && deadline_ms.is_none());
    test_scenario::return_shared(game);
    scenario.end();
}

#[test]
fun waiting_player_can_claim_victory_at_the_deadline() {
    let mut scenario = started_game();
    start_timed_turn(&mut scenario, PLAYER_TWO, 0);

    let mut game = scenario.take_shared<Game>();
    game::claim_timeout(&mut game, scenario.ctx());
    let (_, _, _, _, winner) = game::view_fields_for_testing(game::get_game(&game));
    assert!(winner == option::some(PLAYER_TWO));
    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ETurnStillActive)]
fun timeout_cannot_be_claimed_before_the_deadline() {
    let mut scenario = started_game();
    start_timed_turn(&mut scenario, PLAYER_TWO, 1);

    let mut game = scenario.take_shared<Game>();
    game::claim_timeout(&mut game, scenario.ctx());
    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ETurnExpired)]
fun move_is_rejected_at_the_deadline() {
    let mut scenario = started_game();
    start_timed_turn(&mut scenario, PLAYER_ONE, 0);

    let mut game = scenario.take_shared<Game>();
    game::play_turn(&mut game, 0, 1, scenario.ctx());
    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::ENotWaitingPlayer)]
fun timed_out_player_cannot_claim_victory() {
    let mut scenario = started_game();
    start_timed_turn(&mut scenario, PLAYER_ONE, 0);

    let mut game = scenario.take_shared<Game>();
    game::claim_timeout(&mut game, scenario.ctx());
    test_scenario::return_shared(game);
    scenario.end();
}

fun purchase_color(scenario: &mut Scenario, player: address, color: u8, amount: u64) {
    scenario.next_tx(player);
    let mut game = scenario.take_shared<Game>();
    let settings = scenario.take_immutable<Settings>();
    let payment = sui::coin::mint_for_testing<SUI>(amount, scenario.ctx());

    game::buy_skin(&mut game, &settings, color, payment, scenario.ctx());

    test_scenario::return_immutable(settings);
    test_scenario::return_shared(game);
}

#[test]
fun purchasing_color_pays_publisher_and_keeps_turn() {
    let mut scenario = started_game();
    purchase_color(&mut scenario, PLAYER_TWO, 4, SKIN_PRICE_MIST);

    scenario.next_tx(PUBLISHER);
    let game = scenario.take_shared<Game>();
    let (players, _, current_player, _, _) = game::view_fields_for_testing(game::get_game(&game));
    let (_, color, purchased_color) = game::player_fields_for_testing(&players[1]);
    assert!(color == 4 && purchased_color);
    assert!(current_player == option::some(PLAYER_ONE));

    let paid = scenario.take_from_sender<Coin<SUI>>();
    assert!(paid.value() == SKIN_PRICE_MIST);
    scenario.return_to_sender(paid);
    test_scenario::return_shared(game);
    scenario.end();
}

#[test, expected_failure(abort_code = game::EIncorrectPayment)]
fun purchasing_color_requires_exact_payment() {
    let mut scenario = started_game();
    purchase_color(&mut scenario, PLAYER_TWO, 4, SKIN_PRICE_MIST - 1);
    scenario.end();
}

#[test, expected_failure(abort_code = game::EColorAlreadyPurchased)]
fun player_can_purchase_only_one_color_per_game() {
    let mut scenario = started_game();
    purchase_color(&mut scenario, PLAYER_TWO, 4, SKIN_PRICE_MIST);
    purchase_color(&mut scenario, PLAYER_TWO, 5, SKIN_PRICE_MIST);
    scenario.end();
}
