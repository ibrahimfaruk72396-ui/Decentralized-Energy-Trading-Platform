;; EnergyPool.clar

(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-INVALID-AMOUNT u301)
(define-constant ERR-INVALID-PRICE u302)
(define-constant ERR-LISTING-NOT-FOUND u303)
(define-constant ERR-LISTING-EXPIRED u304)
(define-constant ERR-INVALID-EXPIRY u305)
(define-constant ERR-INSUFFICIENT-SUPPLY u306)
(define-constant ERR-PRICE-MISMATCH u307)
(define-constant ERR-INVALID-REGION u308)
(define-constant ERR-SELLER-NOT-OWNER u309)
(define-constant ERR-CONTRACT-NOT-SET u310)

(define-constant MICRO-KWH u1000000)
(define-constant MAX-EXPIRY-BLOCKS u10080)
(define-constant MIN-LISTING-AMOUNT u1000000)

(define-data-var pricing-contract principal 'SP000000000000000000002Q6VF78.dynamic-pricing)
(define-data-var verification-contract principal 'SP000000000000000000002Q6VF78.supply-verification)

(define-map energy-listings
  uint
  {
    seller: principal,
    region: (string-ascii 100),
    amount-micro-kwh: uint,
    price-per-micro-kwh: uint,
    expiry-block: uint,
    created-at: uint,
    active: bool
  }
)

(define-map listings-by-seller
  principal
  (list 200 uint)
)

(define-data-var next-listing-id uint u0)

(define-read-only (get-listing (id uint))
  (map-get? energy-listings id)
)

(define-read-only (get-listings-by-seller (seller principal))
  (map-get? listings-by-seller seller)
)

(define-read-only (get-next-id)
  (var-get next-listing-id)
)

(define-private (validate-region (region (string-ascii 100)))
  (if (and (> (len region) u0) (<= (len region) u100))
      (ok true)
      (err ERR-INVALID-REGION))
)

(define-private (validate-amount (amount uint))
  (if (>= amount MIN-LISTING-AMOUNT)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-price (price uint))
  (if (and (> price u0) (<= price u1000000))
      (ok true)
      (err ERR-INVALID-PRICE))
)

(define-private (validate-expiry (expiry uint))
  (let ((blocks-ahead (- expiry block-height)))
    (if (and (> blocks-ahead u0) (<= blocks-ahead MAX-EXPIRY-BLOCKS))
        (ok true)
        (err ERR-INVALID-EXPIRY)))
)

(define-public (set-pricing-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (contract-call? .supply-verification get-oracle)) (err ERR-NOT-AUTHORIZED))
    (var-set pricing-contract contract)
    (ok true)
  )
)

(define-public (set-verification-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (contract-call? .supply-verification get-oracle)) (err ERR-NOT-AUTHORIZED))
    (var-set verification-contract contract)
    (ok true)
  )
)

(define-public (create-listing
  (region (string-ascii 100))
  (amount-micro-kwh uint)
  (price-per-micro-kwh uint)
  (expiry-block uint)
)
  (let (
        (listing-id (var-get next-listing-id))
        (current-price (unwrap-panic (contract-call? .dynamic-pricing get-current-price region)))
      )
    (try! (validate-region region))
    (try! (validate-amount amount-micro-kwh))
    (try! (validate-price price-per-micro-kwh))
    (try! (validate-expiry expiry-block))
    (asserts! (<= price-per-micro-kwh (+ current-price (/ (* current-price u10) u100))) (err ERR-PRICE-MISMATCH))
    
    (map-set energy-listings listing-id
      {
        seller: tx-sender,
        region: region,
        amount-micro-kwh: amount-micro-kwh,
        price-per-micro-kwh: price-per-micro-kwh,
        expiry-block: expiry-block,
        created-at: block-height,
        active: true
      }
    )
    
    (map-set listings-by-seller tx-sender
      (unwrap-panic (as-max-len? 
        (append (default-to (list ) (map-get? listings-by-seller tx-sender)) listing-id)
        u200
      ))
    )
    
    (var-set next-listing-id (+ listing-id u1))
    (ok listing-id)
  )
)

(define-public (cancel-listing (listing-id uint))
  (let ((listing (unwrap! (map-get? energy-listings listing-id) (err ERR-LISTING-NOT-FOUND))))
    (asserts! (is-eq (get seller listing) tx-sender) (err ERR-SELLER-NOT-OWNER))
    (asserts! (get active listing) (err ERR-LISTING-NOT-FOUND))
    (asserts! (>= (get expiry-block listing) block-height) (err ERR-LISTING-EXPIRED))
    
    (map-set energy-listings listing-id
      (merge listing { active: false })
    )
    (ok true)
  )
)

(define-public (fill-listing (listing-id uint) (amount-micro-kwh uint))
  (let (
        (listing (unwrap! (map-get? energy-listings listing-id) (err ERR-LISTING-NOT-FOUND)))
      )
    (asserts! (get active listing) (err ERR-LISTING-NOT-FOUND))
    (asserts! (<= block-height (get expiry-block listing)) (err ERR-LISTING-EXPIRED))
    (asserts! (<= amount-micro-kwh (get amount-micro-kwh listing)) (err ERR-INSUFFICIENT-SUPPLY))
    (asserts! (not (is-eq (get seller listing) tx-sender)) (err ERR-NOT-AUTHORIZED))
    
    (map-set energy-listings listing-id
      (merge listing {
        amount-micro-kwh: (if (is-eq amount-micro-kwh (get amount-micro-kwh listing))
                              u0
                              (- (get amount-micro-kwh listing) amount-micro-kwh)),
        active: (not (is-eq amount-micro-kwh (get amount-micro-kwh listing)))
      })
    )
    
    (ok {
      seller: (get seller listing),
      buyer: tx-sender,
      amount: amount-micro-kwh,
      total-price: (* amount-micro-kwh (get price-per-micro-kwh listing))
    })
  )
)

(define-read-only (get-active-listings-in-region (region (string-ascii 100)))
  (filter
    (lambda (id) 
      (match (map-get? energy-listings id)
        listing (and 
          (get active listing)
          (is-eq (get region listing) region)
          (<= block-height (get expiry-block listing))
        )
        false
      )
    )
    (list u0 u1 u2 u3 u4 u5 u6 u7 u8 u9)
  )
)