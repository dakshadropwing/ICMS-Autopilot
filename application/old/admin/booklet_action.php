<?php
include('../connection.php');
if(isset($_REQUEST['booksub']))
{
  $bkqry="select * from t_idgen where f_name='t_booklet'";
  $bksql=mysql_query($bkqry);
  $bkres=mysql_fetch_array($bksql);
  $bid1=$bkres['f_id'];
  $bid=$bid1+1; 
  
  $compnam=$_REQUEST['scompany'];
  $vendo=$_REQUEST['svendor'];
   $starts=$_REQUEST['starts'];
  $quan=$_REQUEST['quanti'];
  $dat=date("d-m-Y");
  
  $cond=$starts + $quan;
  
  $que3="insert into t_booklet values('$bid','$compnam','$vendo','$starts','$quan','$dat')";
    $qr3=mysql_query($que3);
   if($qr3)
    {
      mysql_query("update t_idgen set f_id='$bid' where f_name='t_booklet' ");
	 
	 
				for($i=$starts;$i<$cond;$i++)
				{
					$bokqry="select * from t_idgen where f_name='t_booknumber'";
					$boksql=mysql_query($bokqry);
					$bokres=mysql_fetch_array($boksql);
					$blid1=$bokres['f_id'];
					$blid=$blid1+1;	  
							 
					 $inquery="insert into t_booknumber values('$blid',$bid,'$i','Active')";
					$inqry=mysql_query($inquery);
					if($inqry)
				     {
			  			mysql_query("update t_idgen set f_id='$blid' where f_name='t_booknumber'");
						
				
				     }
			  } 
           $result1 ="Record Inserted successfully";
      }
      else
			{
					$result1 ="Record failed to submit";
			}
}

?>