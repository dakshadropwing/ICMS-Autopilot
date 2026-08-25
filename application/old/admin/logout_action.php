<?php
session_start();
ob_start();
include('../connection.php');
unset($_SESSION['u_id']);
unset($_SESSION['qry']);
unset($_SESSION['qry1']);
unset($_SESSION['qry2']);
unset($_SESSION['qry3']);
unset($_SESSION['qry4']);
unset($_SESSION['qry5']);
unset($_SESSION['qry6']);
unset($_SESSION['qry7']);
unset($_SESSION['qry8']);
unset($_SESSION['qry9']);
unset($_SESSION['qry10']);
unset($_SESSION['qry22']);

header("location:index.php");
?>