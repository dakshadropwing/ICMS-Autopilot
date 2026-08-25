<?php 
include('../connection.php');
if(isset($_REQUEST['mani_submit']))
{
  $qry="select * from t_idgen where f_name='t_manid'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
  $ge_id=$id+1;
  
  $qry1="select * from t_idgen where f_name='t_mannum'";
  $qr1=mysql_query($qry1);
  $res1=mysql_fetch_array($qr1);
  $id1=$res1['f_id'];
  
  
  
  $i_id=$id1+1;
  
  $in = "Mani ".$i_id;
  
  /*$name=$_REQUEST['cname'];*/
   $dat=date("d-m-Y");
   $idd=$_POST['cid'];
  
  
   $query33="insert into t_manifest values('$ge_id','$in','$idd','$dat')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$ge_id' where f_name='t_manid' ");
	  $ans="update t_idgen set f_id='$i_id' where f_name='t_mannum' ";
	  $s=mysql_query($ans);
	  
	  $qwr="update t_ship_details set f_manifest_no='$in' where f_customer='$idd' ";
	  $t=mysql_query($qwr);
	  
	  
	  
	  $result1 ="Record Inserted successfully";
	    @header("location:admin_mfest_details.php?pid=$_REQUEST[pid]");   
   }
  else
   {
      $result1 ="Record is failed to submit";
   }
  
}
?>