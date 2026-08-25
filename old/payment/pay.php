<?php

require('config.php');
require('razorpay-php/Razorpay.php');
session_start();

// Create the Razorpay Order

use Razorpay\Api\Api;

$api = new Api($keyId, $keySecret);

//
// We create an razorpay order using orders api
// Docs: https://docs.razorpay.com/docs/orders
//
/*
$sql=mysql_query("select * from billing_dts where bid='".$_GET['mid']."'");
$row=mysql_fetch_array($sql);
*/
$orderData = [
    'receipt'         => $_GET['email_id'],
    'amount'          => $_GET['prod_total'] * 100, // 100 rupees in paise
    'currency'        => 'INR',
    'payment_capture' => 1 // auto capture
];

$razorpayOrder = $api->order->create($orderData);

$razorpayOrderId = $razorpayOrder['id'];

$_SESSION['razorpay_order_id'] = $razorpayOrderId;
$_SESSION['mid']=$_GET['email_id'];

$displayAmount = $amount = $orderData['amount'];

if ($displayCurrency !== 'INR')
{
    $url = "https://api.fixer.io/latest?symbols=$displayCurrency&base=INR";
    $exchange = json_decode(file_get_contents($url), true);

    $displayAmount = $exchange['rates'][$displayCurrency] * $amount / 100;
}

$checkout = 'automatic';

if (isset($_GET['checkout']) and in_array($_GET['checkout'], ['automatic', 'manual'], true))
{
    $checkout = $_GET['checkout'];
}

$data = [
    "key"               => $keyId,
    "amount"            => $amount,
    "name"              => $_GET['fname'],
    "description"       => $_GET['fname'],
    "image"             => "logod.png",
    "prefill"           => [
    "name"              => $_GET['fname'],
    "email"             => $_GET['email_id'],
    "contact"           => $_GET['mob_no'],
    ],
    "notes"             => [
    "address"           => $_GET['mob_no'],
    "merchant_order_id" => $_GET['email_id'],
    ],
    "theme"             => [
    "color"             => "#F37254"
    ],
    "order_id"          => $razorpayOrderId,
];

if ($displayCurrency !== 'INR')
{
    $data['display_currency']  = $displayCurrency;
    $data['display_amount']    = $displayAmount;
}

$json = json_encode($data);

require("checkout/{$checkout}.php");