(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-SUPPLY u101)
(define-constant ERR-INVALID-DEMAND u102)
(define-constant ERR-INVALID-REGION u103)
(define-constant ERR-PRICE-NOT-SET u104)
(define-constant ERR-INVALID-BASE-PRICE u105)
(define-constant ERR-INVALID-ELASTICITY u106)
(define-constant ERR-INVALID-MIN-PRICE u107)
(define-constant ERR-INVALID-MAX-PRICE u108)
(define-constant ERR-REGION-NOT-FOUND u109)
(define-constant ERR-ORACLE-NOT-SET u110)
(define-constant ERR-SUPPLY-OVERFLOW u111)
(define-constant ERR-PRICE-CAP-VIOLATION u112)

(define-constant MICRO-UNITS u1000000)
(define-constant MAX-SUPPLY u1000000000)
(define-constant MAX-PRICE u100000)
(define-constant MIN-PRICE u100)

(define-data-var oracle-principal (optional principal) none)
(define-data-var base-price-per-kwh uint u50000)
(define-data-var price-elasticity uint u200)
(define-data-var min-price-cap uint u10000)
(define-data-var max-price-cap uint u200000)

(define-map region-supply
  (string-ascii 20)
  uint
)

(define-map region-demand
  (string-ascii 20)
  uint
)

(define-map region-base-price
  (string-ascii 20)
  uint
)

(define-map region-price-history
  { region: (string-ascii 20), height: uint }
  uint
)

(define-read-only (get-oracle)
  (var-get oracle-principal)
)

(define-read-only (get-current-price (region (string-ascii 20)))
  (let (
        (supply (default-to u0 (map-get? region-supply region)))
        (demand (default-to u0 (map-get? region-demand region)))
        (base-price (default-to (var-get base-price-per-kwh) (map-get? region-base-price region)))
      )
    (ok (calculate-dynamic-price supply demand base-price region))
  )
)

(define-read-only (get-price-history (region (string-ascii 20)) (height uint))
  (map-get? region-price-history { region: region, height: height })
)

(define-read-only (get-region-stats (region (string-ascii 20)))
  (ok {
    supply: (default-to u0 (map-get? region-supply region)),
    demand: (default-to u0 (map-get? region-demand region)),
    base-price: (default-to (var-get base-price-per-kwh) (map-get? region-base-price region))
  })
)

(define-private (validate-region (region (string-ascii 20)))
  (if (and (> (len region) u0) (<= (len region) u20))
      (ok true)
      (err ERR-INVALID-REGION))
)

(define-private (validate-supply (amount uint))
  (if (and (>= amount u0) (<= amount MAX-SUPPLY))
      (ok true)
      (err ERR-INVALID-SUPPLY))
)

(define-private (validate-demand (amount uint))
  (if (>= amount u0)
      (ok true)
      (err ERR-INVALID-DEMAND))
)

(define-private (validate-price (price uint))
  (if (and (>= price MIN-PRICE) (<= price MAX-PRICE))
      (ok true)
      (err ERR-PRICE-CAP-VIOLATION))
)

(define-private (calculate-dynamic-price (supply uint) (demand uint) (base-price uint) (region (string-ascii 20)))
  (let (
        (total-available (if (> supply demand) (- supply demand) u0))
        (elasticity (var-get price-elasticity))
        (price-drop (if (> total-available u0)
                        (/ (* total-available elasticity) (+ supply u1))
                        u0))
        (raw-price (- base-price price-drop))
        (capped-price (if (< raw-price (var-get min-price-cap))
                          (var-get min-price-cap)
                          (if (> raw-price (var-get max-price-cap))
                              (var-get max-price-cap)
                              raw-price)))
      )
    capped-price
  )
)

(define-public (set-oracle (new-oracle principal))
  (let ((current (var-get oracle-principal)))
    (asserts! (or (is-none current) (is-eq (some tx-sender) current)) (err ERR-NOT-AUTHORIZED))
    (var-set oracle-principal (some new-oracle))
    (ok true)
  )
)

(define-public (update-supply (region (string-ascii 20)) (amount uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-region region))
    (try! (validate-supply amount))
    (map-set region-supply region amount)
    (ok (record-price region))
  )
)

(define-public (update-demand (region (string-ascii 20)) (amount uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-region region))
    (try! (validate-demand amount))
    (map-set region-demand region amount)
    (ok (record-price region))
  )
)

(define-public (set-region-base-price (region (string-ascii 20)) (price uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-region region))
    (try! (validate-price price))
    (map-set region-base-price region price)
    (ok true)
  )
)

(define-public (set-global-base-price (price uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-price price))
    (var-set base-price-per-kwh price)
    (ok true)
  )
)

(define-public (set-price-elasticity (elasticity uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= elasticity u1000) (err ERR-INVALID-ELASTICITY))
    (var-set price-elasticity elasticity)
    (ok true)
  )
)

(define-public (set-min-price-cap (price uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (asserts! (>= price MIN-PRICE) (err ERR-INVALID-MIN-PRICE))
    (var-set min-price-cap price)
    (ok true)
  )
)

(define-public (set-max-price-cap (price uint))
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq (some tx-sender) (var-get oracle-principal)) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= price MAX-PRICE) (err ERR-INVALID-MAX-PRICE))
    (var-set max-price-cap price)
    (ok true)
  )
)

(define-private (record-price (region (string-ascii 20)))
  (let ((price (unwrap-panic (get-current-price region))))
    (map-set region-price-history
      { region: region, height: block-height }
      price
    )
    price
  )
)

(define-public (batch-update (region (string-ascii 20)) (supply uint) (demand uint))
  (begin
    (try! (update-supply region supply))
    (try! (update-demand region demand))
    (ok true)
  )
)