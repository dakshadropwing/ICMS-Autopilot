<?php
include("../connection.php");
if(isset($_POST['ship_submit']))
{
$ven=$_REQUEST['vendor'];
$dest=$_REQUEST['dest'];
$weit=$_REQUEST['charweit'];
$qry1="select min(f_weight),f_wid from t_weight where f_did='".$dest."' AND f_vid='".$ven."' AND f_weight >='".$weit."'";
$qr1=mysql_query($qry1);
$q=mysql_fetch_array($qr1);
$id=$q['f_wid'];
if($qr1)
{  
	$qry1 = "select * from t_amount where f_wid='$id'";
	$qr1 = mysql_query($qry1);
	$q1 = mysql_fetch_array($qr1);	
	$tot = $q1['f_amount'];	
	echo $tot;	
	} 
 }
?>