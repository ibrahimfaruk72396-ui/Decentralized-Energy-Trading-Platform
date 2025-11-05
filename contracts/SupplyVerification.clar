;; SupplyVerification.clar

(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-INVALID-DEVICE-ID u201)
(define-constant ERR-INVALID-READING u202)
(define-constant ERR-DEVICE-NOT-REGISTERED u203)
(define-constant ERR-ORACLE-NOT-SET u204)
(define-constant ERR-INVALID-TIMESTAMP u205)
(define-constant ERR-INVALID-LOCATION u206)
(define-constant ERR-READING-TOO-OLD u207)
(define-constant ERR-DEVICE-ALREADY-EXISTS u208)
(define-constant ERR-INVALID-ENERGY-TYPE u209)

(define-constant MAX-READING-AGE u1440)
(define-constant MICRO-KWH u1000000)
(define-constant MAX-DEVICE-ID-LENGTH u32)

(define-data-var oracle-principal (optional principal) none)
(define-data-var dynamic-pricing-contract principal 'SP000000000000000000002Q6VF78.dynamic-pricing)

(define-map devices
  (string-ascii 32)
  {
    owner: principal,
    location: (string-ascii 100),
    energy-type: (string-ascii 20),
    capacity-kw: uint,
    registered-at: uint,
    verified: bool
  }
)

(define-map device-readings
  { device-id: (string-ascii 32), timestamp: uint }
  {
    kwh-produced: uint,
    kwh-consumed: uint,
    verified-at: uint,
    block-height: uint
  }
)

(define-map latest-reading
  (string-ascii 32)
  uint
)

(define-read-only (get-device (device-id (string-ascii 32)))
  (map-get? devices device-id)
)

(define-read-only (get-reading (device-id (string-ascii 32)) (timestamp uint))
  (map-get? device-readings { device-id: device-id, timestamp: timestamp })
)

(define-read-only (get-latest-reading-timestamp (device-id (string-ascii 32)))
  (map-get? latest-reading device-id)
)

(define-read-only (get-oracle)
  (var-get oracle-principal)
)

(define-private (validate-device-id (id (string-ascii 32)))
  (if (and (> (len id) u0) (<= (len id) MAX-DEVICE-ID-LENGTH))
      (ok true)
      (err ERR-INVALID-DEVICE-ID))
)

(define-private (validate-location (loc (string-ascii 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-energy-type (typ (string-ascii 20)))
  (if (or (is-eq typ "solar") (is-eq typ "wind") (is-eq typ "hydro"))
      (ok true)
      (err ERR-INVALID-ENERGY-TYPE))
)

(define-private (validate-reading (kwh uint))
  (if (>= kwh u0)
      (ok true)
      (err ERR-INVALID-READING))
)

(define-private (validate-timestamp (ts uint))
  (let ((age (- block-height ts)))
    (if (and (>= ts u0) (<= age MAX-READING-AGE))
        (ok true)
        (err ERR-READING-TOO-OLD)))
)

(define-public (set-oracle (new-oracle principal))
  (let ((current (var-get oracle-principal)))
    (asserts! (or (is-none current) (is-eq tx-sender (unwrap-panic current))) (err ERR-NOT-AUTHORIZED))
    (var-set oracle-principal (some new-oracle))
    (ok true)
  )
)

(define-public (register-device
  (device-id (string-ascii 32))
  (location (string-ascii 100))
  (energy-type (string-ascii 20))
  (capacity-kw uint)
)
  (begin
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq tx-sender (unwrap-panic (var-get oracle-principal))) (err ERR-NOT-AUTHORIZED))
    (try! (validate-device-id device-id))
    (try! (validate-location location))
    (try! (validate-energy-type energy-type))
    (asserts! (is-none (map-get? devices device-id)) (err ERR-DEVICE-ALREADY-EXISTS))
    (map-set devices device-id
      {
        owner: tx-sender,
        location: location,
        energy-type: energy-type,
        capacity-kw: capacity-kw,
        registered-at: block-height,
        verified: true
      }
    )
    (ok true)
  )
)

(define-public (submit-reading
  (device-id (string-ascii 32))
  (timestamp uint)
  (kwh-produced uint)
  (kwh-consumed uint)
)
  (let ((device (map-get? devices device-id)))
    (asserts! (is-some (var-get oracle-principal)) (err ERR-ORACLE-NOT-SET))
    (asserts! (is-eq tx-sender (unwrap-panic (var-get oracle-principal))) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some device) (err ERR-DEVICE-NOT-REGISTERED))
    (try! (validate-timestamp timestamp))
    (try! (validate-reading kwh-produced))
    (try! (validate-reading kwh-consumed))
    (map-set device-readings
      { device-id: device-id, timestamp: timestamp }
      {
        kwh-produced: kwh-produced,
        kwh-consumed: kwh-consumed,
        verified-at: block-height,
        block-height: block-height
      }
    )
    (map-set latest-reading device-id timestamp)
    (let ((net (+ kwh-produced (- kwh-consumed))))
      (try! (contract-call? .dynamic-pricing update-supply
              (get location (unwrap-panic device))
              (* net MICRO-KWH)))
    )
    (ok true)
  )
)

(define-public (set-pricing-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (unwrap-panic (var-get oracle-principal))) (err ERR-NOT-AUTHORIZED))
    (var-set dynamic-pricing-contract contract)
    (ok true)
  )
)

(define-public (get-total-supply-for-region (region (string-ascii 100)))
  (let (
        (devices (filter (lambda (d) (is-eq (get location d) region)) (map-get? devices)))
      )
    (fold + (map (lambda (d) (get kwh-produced (unwrap-panic (get-reading (get device-id d) (unwrap-panic (get-latest-reading-timestamp (get device-id d))))))) devices) u0)
  )
)